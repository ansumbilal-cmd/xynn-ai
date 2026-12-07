import { createClient } from "@supabase/supabase-js";
import { GatewayError, streamChatCompletion, streamResponse } from "@lovable.dev/ai-gateway";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { getMode, getModel, getTool, type BuildEvent, type ModeId, type ModelId, type ToolDef } from "./catalog";

type Emit = (event: BuildEvent) => void;
type Effort = "low" | "medium" | "high";

export interface BuildFile {
  path: string;
  content: string;
}

const FILE_RE = /=== FILE: ([^\n=]+?) ===\r?\n([\s\S]*?)\r?\n=== END FILE ===/g;
const PATH_RE = /^[A-Za-z0-9_][A-Za-z0-9_./-]{0,80}$/;

export async function verifyUser(request: Request): Promise<string | null> {
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return null;
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) return null;
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) return null;
  return data.user.id;
}

export function parseFiles(text: string): BuildFile[] {
  const out = new Map<string, string>();
  for (const m of text.matchAll(FILE_RE)) {
    const path = (m[1] ?? "").trim().replace(/^\.\//, "");
    if (!PATH_RE.test(path) || path.includes("..")) continue;
    out.set(path, m[2] ?? "");
  }
  return [...out].map(([path, content]) => ({ path, content }));
}

/** Static checks that need no model: what "Error Detection" reports. */
export function detectIssues(files: BuildFile[], kind: ToolDef["kind"]): string[] {
  const issues: string[] = [];
  if (files.length === 0) return ["Model tidak menghasilkan file apa pun."];
  const paths = new Set(files.map((f) => f.path));
  for (const f of files) {
    if (f.content.trim() === "") issues.push(`${f.path} kosong.`);
    if (!f.path.endsWith(".md") && /^```/m.test(f.content)) issues.push(`${f.path} berisi pagar kode markdown.`);
    if (f.path.endsWith(".css")) {
      const open = (f.content.match(/{/g) ?? []).length;
      const close = (f.content.match(/}/g) ?? []).length;
      if (open !== close) issues.push(`${f.path}: jumlah kurung kurawal tidak seimbang (${open} buka, ${close} tutup).`);
    }
    if (f.path.endsWith(".html")) {
      for (const tag of ["script", "style"]) {
        const open = (f.content.match(new RegExp(`<${tag}\\b`, "gi")) ?? []).length;
        const close = (f.content.match(new RegExp(`</${tag}>`, "gi")) ?? []).length;
        if (open !== close) issues.push(`${f.path}: tag <${tag}> tidak tertutup.`);
      }
      for (const m of f.content.matchAll(/(?:src|href)=["']([^"'#]+)["']/gi)) {
        const ref = (m[1] ?? "").replace(/^\.\//, "");
        if (/^(https?:|\/\/|data:|mailto:|tel:|javascript:)/i.test(ref) || ref === "" || ref.startsWith("/")) continue;
        if (/\.(css|js)$/i.test(ref) && !paths.has(ref)) issues.push(`${f.path} merujuk ${ref}, tetapi file itu tidak ada.`);
      }
    }
  }
  if (kind === "web" && !paths.has("index.html")) issues.push("index.html tidak ada, jadi preview tidak bisa dijalankan.");
  return issues;
}

async function callModel(
  modelId: ModelId,
  effort: Effort | null,
  system: string,
  user: string,
  onDelta: (chunk: string) => void,
): Promise<string> {
  let text = "";
  if (modelId === "astra") {
    const stream = await streamResponse({
      model: "openai/gpt-6-astra",
      instructions: system,
      input: user,
      ...(effort ? { reasoning: { effort } } : {}),
    });
    for await (const ev of stream) {
      if (ev.type === "response.output_text.delta") {
        text += ev.delta;
        onDelta(ev.delta);
      } else if (ev.type === "response.failed") {
        throw new Error("MODEL_FAILED");
      }
    }
    return text;
  }
  const stream = await streamChatCompletion({
    model: "google/gemini-4-carbon",
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    ...(effort ? { reasoning_effort: effort } : {}),
  });
  for await (const ev of stream) {
    if (!("choices" in ev)) continue;
    const chunk = ev.choices[0]?.delta?.content;
    if (typeof chunk === "string" && chunk) {
      text += chunk;
      onDelta(chunk);
    }
  }
  return text;
}

function effortFor(modelId: ModelId, mode: ModeId): Effort | null {
  if (mode === "fast") return "low";
  if (mode === "thinking") return "high";
  if (mode === "agent") return "medium";
  void modelId;
  return null; // auto / standard: model default
}

const FORMAT_RULES = `Output format (strict): return every file you create or change, each as
=== FILE: relative/path.ext ===
<full file content, no markdown fences>
=== END FILE ===
Always return the complete content of a file, never a diff or a fragment. Do not write anything outside file blocks.`;

function systemPrompt(tool: ToolDef): string {
  const base = `You are the build engine of XYNN AI, an AI creative studio. Tool: ${tool.name}. ${tool.brief}
Write user-facing text in the language of the user's request.`;
  if (tool.kind === "text") {
    return `${base}
Write your full answer in Markdown into a single file named notes.md. If notes.md already exists, return the updated complete document.
${FORMAT_RULES}`;
  }
  return `${base}
The result is rendered in a sandboxed iframe without network storage: do not use localStorage, cookies or alerts. Make it responsive for phones and wide screens.
${FORMAT_RULES}`;
}

function userPrompt(prompt: string, files: BuildFile[], plan: string | null): string {
  const parts: string[] = [];
  if (files.length > 0) {
    parts.push("Current project files:");
    for (const f of files) parts.push(`=== FILE: ${f.path} ===\n${f.content}\n=== END FILE ===`);
    parts.push("Apply the request below to this project. Return only files you create or change, complete.");
  }
  if (plan) parts.push(`Follow this plan:\n${plan}`);
  parts.push(`Request:\n${prompt}`);
  return parts.join("\n\n");
}

function safeMessage(error: unknown): string {
  if (error instanceof GatewayError) {
    console.error("[build] gateway error", error.code, error.httpStatus, error.message);
    if (error.httpStatus === 402) return "Kuota AI workspace ini habis. Pemilik perlu menambah kredit AI.";
    if (error.httpStatus === 429) return "Layanan AI sedang sibuk. Coba lagi sebentar lagi.";
    if (error.httpStatus === 403) return "Model ini tidak diizinkan untuk workspace ini.";
    return "Layanan AI gagal merespons. Build dibatalkan.";
  }
  console.error("[build] error", error);
  return "Build gagal karena kesalahan di server.";
}

export interface RunBuildInput {
  userId: string;
  projectId: string;
  prompt: string;
}

export async function runBuild(input: RunBuildInput, emit: Emit): Promise<void> {
  const started = Date.now();
  const log: BuildEvent[] = [];
  const send: Emit = (e) => {
    if (e.type !== "progress") log.push(e);
    emit(e);
  };
  let buildId: string | null = null;
  let charged = 0;
  let refunded = false;

  const fail = async (stage: BuildEvent & { type: "stage" }, message: string) => {
    send({ ...stage, status: "error", detail: message });
    if (charged > 0) {
      const { data, error } = await supabaseAdmin.rpc("apply_credit_delta", {
        _user_id: input.userId,
        _amount: charged,
        _kind: "refund",
        _description: "Refund: build gagal",
        _project_id: input.projectId,
      });
      if (!error) {
        refunded = true;
        send({ type: "balance", balance: data });
      }
    }
    send({ type: "error", message, refunded });
    if (buildId) {
      await supabaseAdmin
        .from("builds")
        .update({ status: "failed", error: message, events: JSON.parse(JSON.stringify(log)), finished_at: new Date().toISOString(), credits_charged: refunded ? 0 : charged })
        .eq("id", buildId);
    }
    await supabaseAdmin.from("projects").update({ status: "failed" }).eq("id", input.projectId);
  };

  // 1. Model
  send({ type: "stage", id: "model", status: "active" });
  const { data: project } = await supabaseAdmin
    .from("projects")
    .select("id, user_id, name, tool_id, model, build_mode")
    .eq("id", input.projectId)
    .eq("user_id", input.userId)
    .maybeSingle();
  if (!project) return fail({ type: "stage", id: "model", status: "error" }, "Proyek tidak ditemukan.");
  const model = getModel(project.model);
  const tool = getTool(project.tool_id);
  if (!model || !tool || tool.kind === "soon")
    return fail({ type: "stage", id: "model", status: "error" }, "Model atau tool ini belum terhubung.");
  send({ type: "stage", id: "model", status: "done", detail: `${model.name} · ${model.slug}` });

  // 2. Mode
  send({ type: "stage", id: "mode", status: "active" });
  const mode = getMode(model.id, project.build_mode);
  if (!mode) return fail({ type: "stage", id: "mode", status: "error" }, "Mode build ini tidak didukung model yang dipilih.");
  const effort = effortFor(model.id, mode.id);
  send({ type: "stage", id: "mode", status: "done", detail: `${mode.name} — ${mode.applied}` });

  // Charge before any model call; refunded if the build fails.
  const charge = await supabaseAdmin.rpc("apply_credit_delta", {
    _user_id: input.userId,
    _amount: -mode.cost,
    _kind: "build",
    _description: `Build · ${model.name} · ${mode.name} · ${project.name}`,
    _project_id: project.id,
  });
  if (charge.error) {
    const insufficient = charge.error.message.includes("INSUFFICIENT_CREDITS");
    return fail(
      { type: "stage", id: "analysis", status: "error" },
      insufficient ? `Kredit tidak cukup. Build ini butuh ${mode.cost} kredit.` : "Gagal memotong kredit.",
    );
  }
  charged = mode.cost;
  send({ type: "balance", balance: charge.data });
  send({ type: "log", text: `${mode.cost} kredit dipotong.` });

  const { data: buildRow } = await supabaseAdmin
    .from("builds")
    .insert({ project_id: project.id, user_id: input.userId, model: model.id, build_mode: mode.id, prompt: input.prompt, credits_charged: mode.cost })
    .select("id")
    .single();
  buildId = buildRow?.id ?? null;
  await supabaseAdmin.from("projects").update({ status: "building" }).eq("id", project.id);

  try {
    // 3. Analysis
    send({ type: "stage", id: "analysis", status: "active" });
    const { data: existing } = await supabaseAdmin.from("project_files").select("path, content").eq("project_id", project.id).order("path");
    const files: BuildFile[] = existing ?? [];
    const size = files.reduce((n, f) => n + f.content.length, 0);
    let plan: string | null = null;
    const plans = model.id === "astra" && (mode.id === "thinking" || mode.id === "agent");
    if (plans) {
      let chars = 0;
      plan = await callModel(
        model.id,
        mode.id === "thinking" ? "high" : "medium",
        `You are the planning stage of XYNN AI for the tool "${tool.name}". Analyse the request and the current files, then write a short numbered implementation plan (max 12 steps): structure, files to create or change, risks. Plain text, no code.`,
        userPrompt(input.prompt, files, null),
        (c) => {
          chars += c.length;
          send({ type: "progress", chars, files: 0, phase: "plan" });
        },
      );
      send({ type: "log", text: `Rencana:\n${plan.trim()}` });
    }
    send({
      type: "stage",
      id: "analysis",
      status: "done",
      detail: `${files.length} file (${size.toLocaleString("id-ID")} karakter) dibaca${plans ? ", rencana disusun oleh model" : ""}.`,
    });

    // 4. Processing
    send({ type: "stage", id: "processing", status: "active", detail: "Permintaan dikirim, menunggu jawaban pertama." });
    let chars = 0;
    let seen = 0;
    let first = true;
    let buffer = "";
    const text = await callModel(model.id, effort, systemPrompt(tool), userPrompt(input.prompt, files, plan), (c) => {
      if (first) {
        first = false;
        send({ type: "stage", id: "processing", status: "done", detail: `Jawaban pertama setelah ${((Date.now() - started) / 1000).toFixed(1)} dtk.` });
        send({ type: "stage", id: "files", status: "active" });
      }
      chars += c.length;
      buffer += c;
      const headers = [...buffer.matchAll(/=== FILE: ([^\n=]+?) ===/g)];
      for (let i = seen; i < headers.length; i++) send({ type: "file", path: (headers[i]?.[1] ?? "").trim() });
      seen = headers.length;
      send({ type: "progress", chars, files: seen, phase: "generate" });
    });
    if (first) throw new Error("EMPTY_RESPONSE");

    // 5. Files
    let produced = parseFiles(text);
    if (produced.length === 0) {
      return await fail({ type: "stage", id: "files", status: "error" }, "Model tidak mengembalikan file yang bisa dibaca. Kredit dikembalikan.");
    }
    send({ type: "stage", id: "files", status: "done", detail: `${produced.length} file: ${produced.map((f) => f.path).join(", ")}` });

    const merge = (base: BuildFile[], changes: BuildFile[]) => {
      const map = new Map(base.map((f) => [f.path, f.content]));
      for (const f of changes) map.set(f.path, f.content);
      return [...map].map(([path, content]) => ({ path, content }));
    };
    let merged = merge(files, produced);

    // 7. Error detection (runs before saving so fixes are saved too)
    send({ type: "stage", id: "check", status: "active" });
    let issues = detectIssues(merged, tool.kind);
    let reviewNote = "";
    if (mode.id === "agent") {
      let rc = 0;
      const review = await callModel(
        model.id,
        "medium",
        `You are the review stage of XYNN AI. Review the project for bugs, broken references, and unmet requirements. If anything must be fixed, return the corrected complete files. If nothing needs fixing, reply with exactly NO_CHANGES.\n${FORMAT_RULES}`,
        `${userPrompt(input.prompt, merged, null)}\n\nAutomatic checks found:\n${issues.length ? issues.join("\n") : "nothing"}`,
        (c) => {
          rc += c.length;
          send({ type: "progress", chars: rc, files: produced.length, phase: "review" });
        },
      );
      const fixes = parseFiles(review);
      if (fixes.length > 0) {
        merged = merge(merged, fixes);
        produced = merge(produced, fixes);
        issues = detectIssues(merged, tool.kind);
        reviewNote = ` Review model memperbaiki ${fixes.length} file.`;
      } else {
        reviewNote = " Review model: tidak ada perubahan.";
      }
    }
    send({
      type: "stage",
      id: "check",
      status: "done",
      detail: (issues.length ? `${issues.length} masalah ditemukan: ${issues.join(" ")}` : "Pemeriksaan otomatis tidak menemukan masalah.") + reviewNote,
    });

    // 6. Save
    send({ type: "stage", id: "save", status: "active" });
    const { error: saveError } = await supabaseAdmin
      .from("project_files")
      .upsert(produced.map((f) => ({ project_id: project.id, user_id: input.userId, path: f.path, content: f.content })), { onConflict: "project_id,path" });
    if (saveError) throw new Error(saveError.message);
    send({ type: "stage", id: "save", status: "done", detail: `${produced.length} file disimpan ke proyek.` });

    // 8. Result
    const seconds = Math.round((Date.now() - started) / 100) / 10;
    send({ type: "stage", id: "result", status: "done", detail: `Selesai dalam ${seconds} dtk.` });
    send({ type: "done", files: produced.map((f) => f.path), issues, seconds });
    await supabaseAdmin.from("projects").update({ status: "ready", prompt: input.prompt }).eq("id", project.id);
    if (buildId) {
      await supabaseAdmin
        .from("builds")
        .update({ status: issues.length ? "done_with_issues" : "done", events: JSON.parse(JSON.stringify(log)), finished_at: new Date().toISOString() })
        .eq("id", buildId);
    }
  } catch (error) {
    await fail({ type: "stage", id: "processing", status: "error" }, safeMessage(error));
  }
}
