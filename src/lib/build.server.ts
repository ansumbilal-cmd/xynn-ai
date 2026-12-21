import {
  GatewayError,
  streamChatCompletion,
  streamMessage,
  streamResponse,
} from "@lovable.dev/ai-gateway";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  LUNEXA_STEPS,
  OPEN_MODELS,
  gameToolFor,
  getMode,
  getModel,
  getTool,
  type BuildEvent,
  type FileChange,
  type ModeDef,
  type ModelDef,
  type RunKind,
  type ToolDef,
} from "./catalog";
import { diffStats } from "./diff";
import {
  buildGeminiSkillPrompt,
  routeGeminiSkills,
  splitVault,
  vaultSection,
} from "./gemini-skills";
import {
  DEFAULT_GEMINI,
  DirectGoogleError,
  LUNEXA_PRIMARY,
  LUNEXA_ROUTE,
  isKnownModel,
  labelOf,
  newRoute,
  summarizeRoute,
  withFallback,
  type RouteState,
} from "./model-registry";
import { parseModelCommand, resolveGemini, versionCost, type Resolved } from "./gemini-versions";
import {
  applyModelCommand,
  availabilityContext,
  readModelPrefs,
  selectableFn,
  type CommandResult,
} from "./model-prefs.server";
import { splitAttachments } from "./run";
import { pluginPromptFor } from "./plugins.server";
import { extractAndSaveMemory, loadProjectMemories } from "./memory.server";
import { runInBackground } from "./background.server";
import {
  completedFiles,
  hasAudioAttachment,
  lunexaActive,
  lunexaSection,
  missingSkills,
  parseNarrations,
  READ_SKILL_SYSTEM,
  readSkillUser,
  sheetReady,
} from "./lunexa";

type Emit = (event: BuildEvent) => void;
type Effort = "low" | "medium" | "high";

export interface BuildFile {
  path: string;
  content: string;
}

const FILE_RE = /=== FILE: ([^\n=]+?) ===\r?\n([\s\S]*?)\r?\n=== END FILE ===/g;
const PATH_RE = /^[A-Za-z0-9_][A-Za-z0-9_./-]{0,80}$/;
/** Gemini models, their real API IDs and fallback order live in ./model-registry (single source of truth). */
type GeminiSlug = string;

/** A running build with no sign of life for this long is treated as interrupted and refunded. */
export const STALE_MS = 45_000;

export async function verifyUser(request: Request): Promise<string | null> {
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return null;
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin.auth.getUser(token);
    if (error || !data.user) return null;
    return data.user.id;
  } catch {
    return null;
  }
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

/** Text after a marker line such as "=== SUMMARY ===", up to the next marker or the end. */
export function parseSection(text: string, name: "SUMMARY" | "ASK"): string {
  const m = new RegExp(`=== ${name} ===\\r?\\n([\\s\\S]*?)(?=\\r?\\n=== |$)`).exec(text);
  return (m?.[1] ?? "").trim();
}

/** Static checks that need no model: what "Error Detection" reports. */
export function detectIssues(files: BuildFile[], kind: ToolDef["kind"]): string[] {
  const issues: string[] = [];
  if (files.length === 0) return ["Model tidak menghasilkan file apa pun."];
  const paths = new Set(files.map((f) => f.path));
  const dir = (p: string) => p.split("/").slice(0, -1);
  const resolve = (from: string, ref: string) => {
    const parts = dir(from);
    for (const seg of ref.split("/")) {
      if (seg === "." || seg === "") continue;
      if (seg === "..") parts.pop();
      else parts.push(seg);
    }
    return parts.join("/");
  };
  for (const f of files) {
    if (f.content.trim() === "") issues.push(`${f.path} kosong.`);
    if (!f.path.endsWith(".md") && /^```/m.test(f.content))
      issues.push(`${f.path} berisi pagar kode markdown.`);
    if (f.path.endsWith(".css")) {
      const open = (f.content.match(/{/g) ?? []).length;
      const close = (f.content.match(/}/g) ?? []).length;
      if (open !== close)
        issues.push(
          `${f.path}: jumlah kurung kurawal tidak seimbang (${open} buka, ${close} tutup).`,
        );
    }
    if (f.path.endsWith(".js")) {
      for (const m of f.content.matchAll(
        /(?:\bfrom\s*|\bimport\s*\(?\s*)["'](\.{1,2}\/[^"'\n]+)["']/g,
      )) {
        const target = resolve(f.path, m[1] ?? "");
        if (!paths.has(target) && !paths.has(`${target}.js`))
          issues.push(`${f.path} mengimpor ${m[1]}, tetapi file itu tidak ada.`);
      }
      if (/\bfetch\s*\(\s*["'][^"']+\.json["']/.test(f.content))
        issues.push(`${f.path} memuat file JSON lewat fetch; preview bisa macet di layar loading.`);
    }
    if (f.path.endsWith(".html")) {
      for (const tag of ["script", "style"]) {
        const open = (f.content.match(new RegExp(`<${tag}\\b`, "gi")) ?? []).length;
        const close = (f.content.match(new RegExp(`</${tag}>`, "gi")) ?? []).length;
        if (open !== close) issues.push(`${f.path}: tag <${tag}> tidak tertutup.`);
      }
      for (const m of f.content.matchAll(/(?:src|href)=["']([^"'#]+)["']/gi)) {
        const ref = m[1] ?? "";
        if (
          /^(https?:|\/\/|data:|mailto:|tel:|javascript:)/i.test(ref) ||
          ref === "" ||
          ref.startsWith("/")
        )
          continue;
        if (/\.(css|js)$/i.test(ref) && !paths.has(resolve(f.path, ref)))
          issues.push(`${f.path} merujuk ${ref}, tetapi file itu tidak ada.`);
      }
    }
  }
  // A project that uses THREE or gsap must load it: Three.js as an ES module (the preview maps "three"), GSAP as a module or <script>.
  const html = files
    .filter((f) => f.path.endsWith(".html"))
    .map((f) => f.content)
    .join("\n");
  const code = files
    .filter((f) => /\.(m?js|html)$/.test(f.path))
    .map((f) => f.content)
    .join("\n");
  if (
    /\bTHREE\.[A-Z]/.test(code) &&
    !/from\s*["']three["']|three(\.module)?(\.min)?\.js/.test(code)
  ) {
    issues.push(
      'Kode memakai THREE tetapi tidak mengimpornya. Tambahkan import * as THREE from "three"; di file modul yang memakainya.',
    );
  }
  if (
    /\bgsap\.(to|from|fromTo|timeline|set|registerPlugin)\b/.test(code) &&
    !/from\s*["'][^"']*gsap[^"']*["']|gsap(\.min)?\.js/.test(code + html)
  ) {
    issues.push(
      'Kode memakai gsap tetapi tidak memuatnya. Tambahkan <script src="https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.5/gsap.min.js"></script> di <head> index.html.',
    );
  }
  if (kind === "web" && !paths.has("index.html"))
    issues.push("Halaman utama tidak ada, jadi preview tidak bisa dijalankan.");
  return issues;
}

export function fileChanges(
  before: BuildFile[],
  produced: BuildFile[],
): (FileChange & { before: string })[] {
  const old = new Map(before.map((f) => [f.path, f.content]));
  const out: (FileChange & { before: string })[] = [];
  for (const f of produced) {
    const prev = old.get(f.path);
    if (prev === f.content) continue;
    out.push({
      path: f.path,
      status: prev === undefined ? "new" : "changed",
      ...diffStats(prev ?? "", f.content),
      before: prev ?? "",
    });
  }
  return out;
}

export interface Access {
  planId: string;
  planName: string;
  models: string[];
  geminiSlug: GeminiSlug;
  geminiLabel: string;
  dailyCredits: number;
  monthlyCredits: number;
  watermark: boolean;
}

/** The plan decides which models a user may run; the owner role resolves to the top plan in the database. */
export async function resolveAccess(userId: string): Promise<Access> {
  const { data: planId } = await supabaseAdmin.rpc("effective_plan", { _user_id: userId });
  const { data: plan } = await supabaseAdmin
    .from("plans")
    .select("id, name, models, gemini_slug, daily_credits, monthly_credits, watermark")
    .eq("id", planId ?? "free")
    .maybeSingle();
  const slug = isKnownModel(plan?.gemini_slug) ? plan.gemini_slug : DEFAULT_GEMINI;
  return {
    planId: plan?.id ?? "free",
    planName: plan?.name ?? "Free",
    models: withOpenModels(plan?.models ?? ["gemini"]),
    geminiSlug: slug,
    geminiLabel: labelOf(slug),
    dailyCredits: plan?.daily_credits ?? 0,
    monthlyCredits: plan?.monthly_credits ?? 0,
    watermark: plan?.watermark ?? true,
  };
}

/** Lunexa 2.2 is open on every plan (Free included) without changing the plans table. */
export function withOpenModels(models: string[]): string[] {
  return [...new Set([...models, ...OPEN_MODELS])];
}

/** Lunexa runs on Gemini 3.1 Flash Lite first, then the stable Flash/Hydrogen route, with one retry when all are busy. */
export function lunexaRoute(log: (text: string) => void) {
  return newRoute(LUNEXA_PRIMARY, log, true, { priority: LUNEXA_ROUTE, busyRetries: 2 });
}

/** May this plan run this model? */
export function modelAllowed(models: string[], modelId: string): boolean {
  return models.includes(modelId) || (OPEN_MODELS as readonly string[]).includes(modelId);
}

interface Usage {
  input: number;
  output: number;
}

/** One model call (any provider) with the Gemini router; shared by builds and the 3D Story Studio. */
export async function callModel(
  model: ModelDef,
  route: RouteState,
  effort: Effort | null,
  system: string,
  user: string,
  usage: Usage,
  onDelta: (chunk: string) => void,
  images: string[] = [],
): Promise<string> {
  let text = "";
  const push = (chunk: string) => {
    text += chunk;
    onDelta(chunk);
  };
  if (model.id === "astra") {
    const stream = await streamResponse({
      model: "openai/gpt-6-astra",
      instructions: system,
      input: images.length
        ? [
            {
              role: "user" as const,
              content: [
                { type: "input_text" as const, text: user },
                ...images.map((url) => ({
                  type: "input_image" as const,
                  image_url: url,
                  detail: "auto" as const,
                })),
              ],
            },
          ]
        : user,
      ...(effort ? { reasoning: { effort } } : {}),
    });
    for await (const ev of stream) {
      if (ev.type === "response.output_text.delta") push(ev.delta);
      else if (ev.type === "response.completed") {
        const served = (ev.response as { model?: string }).model;
        if (served) {
          route.actual = served;
          route.confirmed = true;
        }
        usage.input += ev.response.usage?.input_tokens ?? 0;
        usage.output += ev.response.usage?.output_tokens ?? 0;
      }
    }
    return text;
  }
  if (model.id === "sonnet" || model.id === "opus") {
    const stream = await streamMessage({
      model: model.id === "opus" ? "anthropic/claude-opus-5-5" : "anthropic/claude-sonnet-5-5",
      max_tokens: 32000,
      system,
      messages: [
        {
          role: "user",
          content: images.length
            ? [
                ...images.map((url) => ({
                  type: "image" as const,
                  source: {
                    type: "base64" as const,
                    media_type: "image/jpeg" as const,
                    data: url.slice(url.indexOf(",") + 1),
                  },
                })),
                { type: "text" as const, text: user },
              ]
            : user,
        },
      ],
      ...(effort === "high" ? { thinking: { type: "adaptive" as const } } : {}),
    });
    for await (const ev of stream) {
      if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") push(ev.delta.text);
      else if (ev.type === "message_start") {
        usage.input += ev.message.usage.input_tokens;
        if (ev.message.model) {
          route.actual = ev.message.model;
          route.confirmed = true;
        }
      } else if (ev.type === "message_delta") usage.output += ev.usage.output_tokens;
    }
    return text;
  }

  const content = images.length
    ? [
        { type: "text" as const, text: user },
        ...images.map((url) => ({ type: "image_url" as const, image_url: { url } })),
      ]
    : user;
  // Gemini goes through the model router: requested model first, then Gemini 3.8 Flash → 3.5 Flash → 4 Hydrogen
  // on rate limit, quota or unavailable model. Prompt and auth errors are not retried on another model.
  const key = process.env["GEMINI_API_KEY"];
  await withFallback(
    route,
    !!key,
    async (c) => {
      if (c.transport === "google-direct")
        return await geminiDirect(key!, c.apiModel, system, content, effort, usage, push);
      let served: string | null = null;
      const stream = await streamChatCompletion({
        model: c.apiModel as never,
        messages: [
          { role: "system", content: system },
          { role: "user", content },
        ],
        stream_options: { include_usage: true },
        ...(effort ? { reasoning_effort: effort } : {}),
      } as never);
      let got = false;
      for await (const ev of stream as AsyncIterable<{
        model?: string;
        choices?: { delta?: { content?: unknown } }[];
        usage?: { prompt_tokens: number; completion_tokens: number } | null;
      }>) {
        if (!("choices" in ev)) continue;
        if (ev.model) served = ev.model;
        if (ev.usage) {
          usage.input += ev.usage.prompt_tokens;
          usage.output += ev.usage.completion_tokens;
        }
        const chunk = ev.choices?.[0]?.delta?.content;
        if (typeof chunk === "string" && chunk) {
          got = true;
          push(chunk);
        }
      }
      if (!got) throw new Error("EMPTY_RESPONSE");
      return served;
    },
    () => text.length > 0,
  );
  return text;
}

type ChatContent =
  string | ({ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } })[];

/** Gemini through Google's own endpoint (OpenAI-compatible, streamed). Throws on any non-OK answer. */
async function geminiDirect(
  key: string,
  model: string,
  system: string,
  content: ChatContent,
  effort: Effort | null,
  usage: Usage,
  push: (chunk: string) => void,
): Promise<string | null> {
  const res = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        stream: true,
        stream_options: { include_usage: true },
        messages: [
          { role: "system", content: system },
          { role: "user", content },
        ],
        ...(effort ? { reasoning_effort: effort } : {}),
      }),
    },
  );
  if (!res.ok || !res.body)
    throw new DirectGoogleError(
      res.status,
      `Google answered ${res.status}: ${(await res.text()).slice(0, 400)}`,
    );
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let got = false;
  let served: string | null = null;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const raw of lines) {
      const line = raw.trim();
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      let ev: {
        model?: string;
        choices?: { delta?: { content?: unknown } }[];
        usage?: { prompt_tokens?: number; completion_tokens?: number } | null;
        error?: { message?: string };
      };
      try {
        ev = JSON.parse(payload) as typeof ev;
      } catch {
        continue;
      }
      if (ev.error)
        throw new DirectGoogleError(500, `Google stream error: ${ev.error.message ?? "unknown"}`);
      if (ev.model) served = ev.model.replace(/^models\//, "");
      if (ev.usage) {
        usage.input += ev.usage.prompt_tokens ?? 0;
        usage.output += ev.usage.completion_tokens ?? 0;
      }
      const chunk = ev.choices?.[0]?.delta?.content;
      if (typeof chunk === "string" && chunk) {
        got = true;
        push(chunk);
      }
    }
  }
  if (!got) throw new DirectGoogleError(0, "Google returned no text");
  return served;
}

function lunexaEffort(mode: ModeDef): Effort {
  return mode.id === "thinking" ? "high" : mode.id === "auto" ? "medium" : "low";
}

function effortFor(mode: ModeDef): Effort | null {
  if (mode.id === "fast") return "low";
  if (mode.id === "thinking") return "high";
  if (mode.id === "agent") return "medium";
  return null; // auto / standard: model default
}

const FORMAT_RULES = `Output format (strict): return every file you create or change, each as
=== FILE: relative/path.ext ===
<full file content, no markdown fences>
=== END FILE ===
Always return the complete content of a file, never a diff or a fragment.
After the last file add one block:
=== SUMMARY ===
<2 to 5 short bullet points, in the user's language, saying what you built or changed>
Write nothing else outside these blocks.`;

function systemPrompt(tool: ToolDef, firstBuild: boolean, prompt?: string, plugins = ""): string {
  // The Skill Vault travels inside the prompt; pick built-in skills from the request alone and give the vault its own top-priority section.
  const { request, vault } = prompt ? splitVault(prompt) : { request: "", vault: null };
  const base = `=== XYNN AI MASTER VAULT V3.8 ACTIVE ===
You are the autonomous engineering core of XYNN AI Creative Studio. Tool: ${tool.name}. ${tool.brief}
Follow the Master Directive:
1. Accuracy and deep requirement understanding over hasty output.
2. Production-grade visual design. Use the look the request or the user's skill sets; only when neither sets one, use the XYNN default: dark navy (#0A0D14), electric cyan/violet accents, refined typography, and glassmorphism.
3. Complete implementation: write full working code, zero placeholders, zero truncated files.
4. Clean sandboxed execution: responsive for mobile and wide screens; no localStorage, cookies, or popup dialogs.
Write user-facing text in the language of the user's request.`;

  const skills = prompt ? buildGeminiSkillPrompt(tool, request, !firstBuild) : null;
  const userSkill = vault ? vaultSection(vault) : "";
  const ask = firstBuild
    ? `\nIf the request is so vague that you cannot tell what to build (for example only "make a game" with no genre, goal or style), do not build. Instead answer with only:
=== ASK ===
<your questions, plus 2 to 4 concrete ideas or options of your own the user can pick from, in the user's language>
If the request gives enough to start, build it and make sensible choices yourself.`
    : "";

  if (tool.kind === "text") {
    return `${base}
Write your full answer in Markdown into a single file named notes.md. If notes.md already exists, return the updated complete document.
${skills?.prompt ?? ""}
${plugins}
${userSkill}
${FORMAT_RULES}`;
  }

  return `${base}
When project files already exist, continue from them: change only what the request needs and keep everything else working. Do not rebuild from scratch.${ask}
${skills?.prompt ?? ""}
${plugins}
${userSkill}
${FORMAT_RULES}`;
}

function talkPrompt(tool: ToolDef, kind: "chat" | "plan", plugins = "", memories = ""): string {
  const base = `=== XYNN AI MASTER VAULT V3.8 ORCHESTRATOR ===
You are the Master Orchestrator and Consultation Specialist of XYNN AI Studio for the tool "${tool.name}".
Answer in the language of the user's message. You can inspect project files and previous conversation.${memories ? "\nThe request includes recalled project memories from earlier sessions: keep your advice consistent with them unless the user now asks otherwise." : ""}
You cannot change files in this mode: do not output file blocks.${plugins ? `\n${plugins}` : ""}`;

  if (kind === "plan") {
    return `${base}
Deconstruct the request following Master Directive V3.8:
1. Task classification & Specialist Agents required (from the 16 specialists: Web 3D, Game 2D/3D, Motion Graphics, Code, QA, etc.).
2. Architecture & File decomposition (numbered steps, max 10 steps).
3. Visual language & theme specifications.
4. Verification & QA checklist.
Plain text only without code. If essential details are missing, offer concrete options first. End by inviting the user to switch to Build mode.`;
  }

  return `${base}
Discuss, advise, analyze references, and solve problems directly. If requirements are vague, propose 2-3 concrete creative directions (gameplay mechanics, animation flow, 3D style, or tech stack). Keep responses sharp, structured, and helpful.`;
}

function userPrompt(
  prompt: string,
  files: BuildFile[],
  plan: string | null,
  history: string,
  /** Recalled project memories (memory.server.ts), already short; "" when there are none. */
  memories = "",
): string {
  const parts: string[] = [];
  if (files.length > 0) {
    parts.push("Current project files:");
    for (const f of files) parts.push(`=== FILE: ${f.path} ===\n${f.content}\n=== END FILE ===`);
    parts.push(
      "Apply the request below to this project. Return only files you create or change, complete.",
    );
  }
  if (memories)
    parts.push(
      `${memories}\nThese were decided in earlier sessions of this project. Keep following them unless the request below changes them.`,
    );
  if (history) parts.push(`Conversation so far (oldest first):\n${history}`);
  if (plan) parts.push(`Follow this plan:\n${plan}`);
  parts.push(`Request:\n${prompt}`);
  return parts.join("\n\n");
}

function safeMessage(error: unknown): string {
  if (error instanceof GatewayError) {
    console.error("[build] gateway error", error.code, error.httpStatus, error.message);
    if (error.httpStatus === 402)
      return "Kuota AI platform sedang habis, jadi model tidak bisa dipanggil.";
    if (error.httpStatus === 429) return "Layanan AI sedang sibuk. Coba lagi sebentar lagi.";
    if (error.httpStatus === 403) return "Model ini tidak diizinkan untuk workspace ini.";
    return "Layanan AI gagal merespons.";
  }
  console.error("[build] error", error);
  if (error instanceof Error && error.message === "EMPTY_RESPONSE")
    return "Model tidak mengirim jawaban. Coba lagi atau ganti mode.";
  if (
    error instanceof DirectGoogleError ||
    (error instanceof Error && error.message.startsWith("Google"))
  )
    return `Gemini (kunci Google) gagal: ${error.message.slice(0, 200)}`;
  return "Terjadi kesalahan di server.";
}

/** Price of a chat or plan turn; the owner can change it in app_settings without a code change. */
export async function chatCost(): Promise<number> {
  const { data } = await supabaseAdmin
    .from("app_settings")
    .select("value")
    .eq("key", "chat_cost")
    .maybeSingle();
  return typeof data?.value === "number" ? data.value : 1;
}

/** Close builds whose worker died: mark them failed and give the credits back, once. */
export interface SettledBuild {
  id: string;
  projectId: string;
  prompt: string;
  kind: string;
}

export async function settleStaleBuilds(userId: string): Promise<SettledBuild[]> {
  const cutoff = new Date(Date.now() - STALE_MS).toISOString();
  const message = "Build terputus sebelum selesai. Kredit dikembalikan.";
  const { data: stale } = await supabaseAdmin
    .from("builds")
    .update({ status: "failed", error: message, finished_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("status", "running")
    .lt("heartbeat_at", cutoff)
    .select("id, project_id, credits_charged, kind, prompt");
  for (const b of stale ?? []) {
    if (b.credits_charged > 0) {
      await supabaseAdmin.rpc("apply_credit_delta", {
        _user_id: userId,
        _amount: b.credits_charged,
        _kind: "refund",
        _description: "Refund: build terputus",
        _project_id: b.project_id,
      });
      await supabaseAdmin.from("builds").update({ credits_charged: 0 }).eq("id", b.id);
    }
    await supabaseAdmin.from("project_messages").insert({
      project_id: b.project_id,
      user_id: userId,
      role: "assistant",
      content: message,
      status: "error",
      build_id: b.id,
    });
    if (b.kind === "build")
      await supabaseAdmin
        .from("projects")
        .update({ status: "failed" })
        .eq("id", b.project_id)
        .eq("status", "building");
  }
  return (stale ?? []).map((b) => ({
    id: b.id,
    projectId: b.project_id,
    prompt: b.prompt,
    kind: b.kind,
  }));
}

/** The text of a message without the Skill Vault and attached files: what the user typed. */
export function typedText(prompt: string): string {
  return splitAttachments(splitVault(prompt).request).text;
}

/**
 * A chat message that is only a model command ("Ganti ke Hydrogen 4", "Kunci model ini", ...).
 * Handled before any build: no credits, no model call, no project files. Saved in the thread like a normal turn.
 * Returns null when the message is not a model command.
 */
export async function handleModelCommand(
  userId: string,
  projectId: string,
  prompt: string,
): Promise<CommandResult | null> {
  const cmd = parseModelCommand(typedText(prompt));
  if (!cmd) return null;
  const { data: project } = await supabaseAdmin
    .from("projects")
    .select("id, model, build_mode")
    .eq("id", projectId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!project)
    return { ok: false, message: "Proyek tidak ditemukan.", prefs: await readModelPrefs(userId) };
  const access = await resolveAccess(userId);
  const { count: running } = await supabaseAdmin
    .from("builds")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("status", "running");
  const result = await applyModelCommand(cmd, {
    userId,
    planSlug: access.geminiSlug,
    allowedModels: access.models,
    project: { model: project.model, build_mode: project.build_mode },
    running: (running ?? 0) > 0,
  });
  if (result.project)
    await supabaseAdmin
      .from("projects")
      .update(result.project)
      .eq("id", projectId)
      .eq("user_id", userId);
  await supabaseAdmin.from("project_messages").insert([
    { project_id: projectId, user_id: userId, role: "user", content: typedText(prompt) },
    {
      project_id: projectId,
      user_id: userId,
      role: "assistant",
      content: result.message,
      status: result.ok ? "done" : "error",
    },
  ]);
  console.info(
    "[model-command]",
    JSON.stringify({ userId, projectId, cmd, ok: result.ok, prefs: result.prefs }),
  );
  return result;
}

export interface RunInput {
  userId: string;
  projectId: string;
  prompt: string;
  kind: RunKind;
  /** Photos attached to this turn, as JPEG data URLs; the model sees them, they are not stored. */
  images: string[];
}

/**
 * One turn in a project: a build (writes files), a chat or a plan (text only).
 * It never depends on the browser staying connected: progress is saved to the build row as it goes.
 */
export async function runBuild(input: RunInput, emit: Emit): Promise<void> {
  // 0. Model commands come before any build: no charge, no model call, no files.
  if (input.images.length === 0) {
    const command = await handleModelCommand(input.userId, input.projectId, input.prompt);
    if (command) {
      emit({
        type: "stage",
        id: "model",
        status: command.ok ? "done" : "error",
        detail: command.message,
      });
      emit({ type: "reply", text: command.message, asked: false });
      emit({
        type: "done",
        kind: "chat",
        files: [],
        changes: [],
        summary: "",
        issues: [],
        seconds: 0,
        tokensIn: 0,
        tokensOut: 0,
      });
      return;
    }
  }
  const started = Date.now();
  const log: BuildEvent[] = [];
  const live = { chars: 0, files: 0, phase: "", tail: "" };
  const usage: Usage = { input: 0, output: 0 };
  let buildId: string | null = null;
  let charged = 0;
  let saving = false;
  let timer: ReturnType<typeof setInterval> | null = null;
  let route: RouteState | null = null;
  let chosen: Resolved | null = null;
  /** Request/response log of every model attempt, saved with the build so it can be audited later. */
  const servedBy = () =>
    route?.actual
      ? ` Diproses oleh ${route.actual}${route.confirmed ? "" : " (belum terkonfirmasi API)"}.`
      : "";
  const routeReport = () => {
    if (!route) return {};
    const lines = route.attempts.map(
      (a) =>
        `${a.ok ? "OK " : "GAGAL"} ${a.apiModel} via ${a.transport}${a.reason ? ` — ${a.reason}` : ""} (${a.ms} ms)`,
    );
    if (lines.length) log.push({ type: "log", text: `Log routing model:\n${lines.join("\n")}` });
    // Required build log: requested model, selected version, real provider and API model ID, fallback or not.
    const s = summarizeRoute(route);
    const record = {
      buildId,
      requested: s.requested,
      selectedVersion: chosen
        ? `${chosen.label} (${chosen.source}: ${chosen.why})`
        : s.requestedLabel,
      provider: s.provider,
      apiModel: s.apiModel,
      reportedByApi: s.reported,
      confirmed: s.confirmed,
      fallback: s.fallback,
      locked: route.allowFallback === false,
    };
    console.info("[build-model]", JSON.stringify(record));
    log.push({
      type: "log",
      text: [
        "Ringkasan model:",
        `- Diminta: ${s.requestedLabel} (${s.requested})`,
        `- Versi terpilih: ${record.selectedVersion}`,
        `- Provider sebenarnya: ${s.provider ?? "belum ada respons"}`,
        `- ID model API: ${s.apiModel ?? "—"}${s.reported ? ` · dilaporkan API: ${s.reported}${s.confirmed ? "" : " (belum terkonfirmasi)"}` : ""}`,
        `- Fallback otomatis: ${s.fallback ? `ya, ke ${s.apiModel}` : "tidak"}`,
      ].join("\n"),
    });
    return route.actual ? { model_slug: route.actual } : {};
  };

  const send: Emit = (e) => {
    if (e.type !== "progress" && e.type !== "delta") log.push(e);
    emit(e);
  };
  const events = () => JSON.parse(JSON.stringify(log)) as never;
  const persist = async () => {
    if (!buildId || saving) return;
    saving = true;
    try {
      await supabaseAdmin
        .from("builds")
        .update({ events: events(), progress: { ...live }, heartbeat_at: new Date().toISOString() })
        .eq("id", buildId)
        .eq("status", "running");
    } finally {
      saving = false;
    }
  };
  const stop = () => {
    if (timer) clearInterval(timer);
    timer = null;
  };
  const onDelta = (phase: string) => (chunk: string) => {
    live.chars += chunk.length;
    live.phase = phase;
    live.tail = (live.tail + chunk).slice(-2400);
    emit({ type: "delta", text: chunk, phase });
  };
  const say = async (content: string, status: "done" | "error") => {
    await supabaseAdmin.from("project_messages").insert({
      project_id: input.projectId,
      user_id: input.userId,
      role: "assistant",
      content,
      status,
      build_id: buildId,
    });
  };

  const fail = async (stage: BuildEvent & { type: "stage" }, message: string) => {
    stop();
    let refunded = false;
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
        .update({
          status: "failed",
          error: message,
          finished_at: new Date().toISOString(),
          credits_charged: refunded ? 0 : charged,
          input_tokens: usage.input,
          output_tokens: usage.output,
          ...routeReport(),
          events: events(),
        })
        .eq("id", buildId);
      await say(message + (refunded ? " Kredit dikembalikan." : ""), "error");
      if (input.kind === "build")
        await supabaseAdmin.from("projects").update({ status: "failed" }).eq("id", input.projectId);
    }
  };

  // 1. Model
  send({ type: "stage", id: "model", status: "active" });
  const { data: project } = await supabaseAdmin
    .from("projects")
    .select("id, user_id, name, tool_id, model, build_mode")
    .eq("id", input.projectId)
    .eq("user_id", input.userId)
    .maybeSingle();
  if (!project)
    return fail({ type: "stage", id: "model", status: "error" }, "Proyek tidak ditemukan.");
  const model = getModel(project.model);
  const picked = getTool(project.tool_id);
  if (!model || !picked || picked.kind === "soon")
    return fail(
      { type: "stage", id: "model", status: "error" },
      "Model atau tool ini belum terhubung.",
    );
  let tool: ToolDef = picked;
  const access = await resolveAccess(input.userId);
  if (!modelAllowed(access.models, model.id)) {
    return fail(
      { type: "stage", id: "model", status: "error" },
      `${model.name} hanya tersedia mulai paket ${model.plan}. Paket Anda: ${access.planName}. Ganti model ke Google Gemini atau upgrade paket.`,
    );
  }
  // The Gemini version is resolved here, before the pipeline starts, from the same saved choice the AI Model
  // page shows. A change made while this build runs only affects the next build.
  let slug = model.slug;
  if (model.id === "gemini") {
    const [prefs, ctx, fileCount, last] = await Promise.all([
      readModelPrefs(input.userId),
      availabilityContext(),
      supabaseAdmin
        .from("project_files")
        .select("id", { count: "exact", head: true })
        .eq("project_id", project.id)
        .then((r) => r.count ?? 0),
      supabaseAdmin
        .from("builds")
        .select("status")
        .eq("project_id", project.id)
        .eq("kind", "build")
        .order("started_at", { ascending: false })
        .limit(1)
        .maybeSingle()
        .then((r) => r.data?.status ?? null),
    ]);
    chosen = resolveGemini(
      prefs,
      access.geminiSlug,
      {
        prompt: typedText(input.prompt),
        toolId: project.tool_id,
        fileCount,
        mode: project.build_mode,
        kind: input.kind,
        escalate: last === "failed" || last === "done_with_issues",
      },
      selectableFn(ctx),
    );
    if (chosen.blocked)
      return fail(
        { type: "stage", id: "model", status: "error" },
        `${chosen.blocked} Kredit tidak dipotong.`,
      );
    slug = chosen.versionId;
  }
  // The router records which model really answered; nothing claims a model before the API confirms it.
  if (model.id === "lunexa") slug = LUNEXA_PRIMARY;
  route =
    model.id === "lunexa"
      ? lunexaRoute((text) => send({ type: "log", text }))
      : newRoute(slug, (text) => send({ type: "log", text }), chosen?.allowFallback ?? true);
  send({
    type: "stage",
    id: "model",
    status: "done",
    detail: chosen
      ? `${model.name} · ${chosen.label} (${chosen.why}) · diminta: ${slug}${chosen.allowFallback ? "" : " · dikunci, tanpa model cadangan"} (model yang memproses dikonfirmasi setelah respons pertama)`
      : model.id === "lunexa"
        ? `${model.name} · jalur: ${LUNEXA_ROUTE.map(labelOf).join(" → ")} (model yang memproses dikonfirmasi setelah respons pertama)`
        : `${model.name} · diminta: ${slug} (model yang memproses dikonfirmasi setelah respons pertama)`,
  });

  // 2. Mode
  send({ type: "stage", id: "mode", status: "active" });
  const mode = getMode(model.id, project.build_mode);
  if (!mode)
    return fail(
      { type: "stage", id: "mode", status: "error" },
      "Mode build ini tidak didukung model yang dipilih.",
    );
  const effort = model.id === "lunexa" ? lunexaEffort(mode) : effortFor(mode);

  await settleStaleBuilds(input.userId);
  const { count: running } = await supabaseAdmin
    .from("builds")
    .select("id", { count: "exact", head: true })
    .eq("user_id", input.userId)
    .eq("status", "running");
  if ((running ?? 0) > 0)
    return fail(
      { type: "stage", id: "mode", status: "error" },
      "Masih ada proses AI lain yang berjalan di akun Anda. Tunggu sampai selesai.",
    );

  const chatPrice = await chatCost();
  // Each Gemini version has its own price (gemini-versions.ts); other providers keep their mode price.
  // Charged once here; a fallback inside this run never charges again.
  const cost =
    input.kind === "build"
      ? model.id === "gemini"
        ? versionCost(slug, mode.id, mode.cost)
        : mode.cost
      : chatPrice;
  send({
    type: "stage",
    id: "mode",
    status: "done",
    detail:
      input.kind === "build"
        ? `${mode.name} — ${mode.applied}`
        : `${input.kind === "chat" ? "Chat" : "Plan"} — hanya teks, file tidak diubah.`,
  });

  // Charge before any model call; refunded if the turn fails.
  const charge = await supabaseAdmin.rpc("apply_credit_delta", {
    _user_id: input.userId,
    _amount: -cost,
    _kind: input.kind === "build" ? "build" : "chat",
    _description: `${input.kind === "build" ? "Build" : input.kind === "chat" ? "Chat" : "Plan"} · ${model.name}${chosen ? ` · ${chosen.label}` : ""}${input.kind === "build" ? ` · ${mode.name}` : ""} · ${project.name}`,
    _project_id: project.id,
  });
  if (charge.error) {
    const insufficient = charge.error.message.includes("INSUFFICIENT_CREDITS");
    return fail(
      { type: "stage", id: "analysis", status: "error" },
      insufficient ? `Kredit tidak cukup. Butuh ${cost} kredit.` : "Gagal memotong kredit.",
    );
  }
  charged = cost;
  send({ type: "balance", balance: charge.data });
  send({ type: "log", text: `${cost} kredit dipotong.` });

  const { data: prior } = await supabaseAdmin
    .from("project_messages")
    .select("role, content")
    .eq("project_id", project.id)
    .order("created_at", { ascending: false })
    .limit(8);
  const history = (prior ?? [])
    .reverse()
    .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content.slice(0, 1500)}`)
    .join("\n");
  // Long-term memory: short notes kept from earlier sessions of this project (preferences, architecture, fixes).
  const memories = await loadProjectMemories(project.id, input.userId);
  if (memories)
    send({
      type: "log",
      text: `${memories.split("\n").length - 1} memori proyek diingat dari sesi sebelumnya.`,
    });
  /** After the turn is saved: keep one short memory if it decided something lasting. Never delays the reply. */
  const remember = (reply: string) =>
    runInBackground("memory", () =>
      extractAndSaveMemory(input.userId, project.id, typedText(input.prompt), reply, input.kind),
    );

  const { data: buildRow } = await supabaseAdmin
    .from("builds")
    .insert({
      project_id: project.id,
      user_id: input.userId,
      model: model.id,
      model_slug: slug,
      build_mode: mode.id,
      kind: input.kind,
      prompt: input.prompt,
      credits_charged: cost,
    })
    .select("id")
    .single();
  buildId = buildRow?.id ?? null;
  await supabaseAdmin.from("project_messages").insert({
    project_id: project.id,
    user_id: input.userId,
    role: "user",
    content: input.prompt,
    build_id: buildId,
  });
  if (input.kind === "build")
    await supabaseAdmin.from("projects").update({ status: "building" }).eq("id", project.id);
  timer = setInterval(() => void persist(), 2500);

  const finish = async (status: string, summary: string, changes: unknown[]) => {
    stop();
    if (!buildId) return;
    await supabaseAdmin
      .from("builds")
      .update({
        status,
        summary,
        changes: changes as never,
        ...routeReport(),
        events: events(),
        progress: { ...live, tail: "" },
        finished_at: new Date().toISOString(),
        credits_charged: charged,
        input_tokens: usage.input,
        output_tokens: usage.output,
      })
      .eq("id", buildId);
  };

  try {
    // 3. Analysis
    send({ type: "stage", id: "analysis", status: "active" });
    const { data: existing } = await supabaseAdmin
      .from("project_files")
      .select("path, content")
      .eq("project_id", project.id)
      .order("path");
    const files: BuildFile[] = existing ?? [];
    const size = files.reduce((n, f) => n + f.content.length, 0);

    // The request decides 2D or 3D, not the tool picked on the form.
    const routed =
      input.kind === "build"
        ? getTool(gameToolFor(tool.id, splitVault(input.prompt).request, files.length > 0))
        : undefined;
    if (routed && routed.id !== tool.id) {
      tool = routed;
      await supabaseAdmin
        .from("projects")
        .update({ tool_id: routed.id, category: routed.category })
        .eq("id", project.id);
      send({
        type: "log",
        text: `Permintaan Anda menyebut ${routed.id === "game-2d" ? "2D" : "3D"}, jadi proyek ini dikerjakan dengan ${routed.name}.`,
      });
    }

    // Installed plugins: one shared section, the same for whichever model this run resolves to.
    const plugins = await pluginPromptFor(input.userId, splitVault(input.prompt).request);
    if (plugins.used.length)
      send({ type: "log", text: `Plugin dipakai: ${plugins.used.join(", ")}.` });

    if (input.kind !== "build") {
      send({
        type: "stage",
        id: "analysis",
        status: "done",
        detail: `${files.length} file (${size.toLocaleString("id-ID")} karakter) dibaca.`,
      });
      send({
        type: "stage",
        id: "processing",
        status: "active",
        detail: "Permintaan dikirim ke model.",
      });
      const text = (
        await callModel(
          model,
          route!,
          input.kind === "plan" ? "medium" : "low",
          talkPrompt(tool, input.kind, plugins.section, memories),
          userPrompt(input.prompt, files, null, history, memories),
          usage,
          onDelta(input.kind),
          input.images,
        )
      ).trim();
      if (!text) throw new Error("EMPTY_RESPONSE");
      send({
        type: "stage",
        id: "processing",
        status: "done",
        detail: `${text.length.toLocaleString("id-ID")} karakter diterima.`,
      });
      for (const id of ["files", "save", "check"] as const)
        send({ type: "stage", id, status: "skipped", detail: "Tidak dijalankan di mode ini." });
      await say(text, "done");
      const seconds = Math.round((Date.now() - started) / 100) / 10;
      send({ type: "reply", text, asked: false });
      send({
        type: "stage",
        id: "result",
        status: "done",
        detail: `Selesai dalam ${seconds} dtk.${servedBy()}`,
      });
      send({
        type: "done",
        kind: input.kind,
        files: [],
        changes: [],
        summary: "",
        issues: [],
        seconds,
        tokensIn: usage.input,
        tokensOut: usage.output,
      });
      await finish("done", text.slice(0, 400), []);
      remember(text);
      return;
    }

    // 3. Multi-Agent Master Architect (Aktif untuk Gemini & semua model)
    let plan: string | null = null;
    const { request: typed, vault } = splitVault(input.prompt);
    const typedOnly = typedText(input.prompt);
    const lunexa = input.kind === "build" && lunexaActive(model.id, typedOnly);
    let lunexaRules = "";
    if (lunexa) {
      // [1/4] Read the skill first: built-in skills, installed SKILL.md and the vault, before any code.
      send({ type: "lunexa", step: 1, text: LUNEXA_STEPS[1] });
      send({
        type: "stage",
        id: "analysis",
        status: "active",
        detail: "Lunexa membaca instruksi skill animasi...",
      });
      const routedSkills = routeGeminiSkills(tool, typed, files.length > 0);
      for (const name of missingSkills(typedOnly, plugins.used))
        send({
          type: "log",
          text: `Skill /${name} belum terpasang, jadi Lunexa memakai aturan animasi bawaannya. Pasang SKILL.md-nya di Plugin Hub agar ikut dibaca.`,
        });
      const skillText = [
        ...routedSkills.map((k) => k.instructions),
        plugins.section,
        vault ? `[USER SKILL VAULT]\n${vault}` : "",
      ]
        .filter(Boolean)
        .join("\n\n");
      const checklist = (
        await callModel(
          model,
          route!,
          mode.id === "thinking" ? "high" : "low",
          READ_SKILL_SYSTEM,
          readSkillUser(typed, skillText),
          usage,
          onDelta("membaca skill"),
        )
      ).trim();
      live.tail = "";
      const names = [
        ...routedSkills.map((k) => k.name),
        ...plugins.used.map((n) => `${n} (SKILL.md)`),
        ...(vault ? ["Skill Vault"] : []),
      ];
      send({
        type: "lunexa",
        step: 1,
        text: LUNEXA_STEPS[1],
        detail: `Skill dibaca: ${names.join(", ")}.`,
      });
      if (checklist) send({ type: "log", text: `Checklist skill:\n${checklist}` });

      // [2/4] Audio: the MP3 was sliced in the browser; never blocked on ElevenLabs.
      send({ type: "lunexa", step: 2, text: LUNEXA_STEPS[2] });
      const narrations = parseNarrations(input.prompt);
      const slices = narrations.reduce((n, a) => n + a.segments.length, 0);
      send({
        type: "lunexa",
        step: 2,
        text: LUNEXA_STEPS[2],
        detail: narrations.length
          ? `${narrations.map((n) => n.name).join(", ")}: ${slices} potongan suara → Adegan 1–${slices}.`
          : hasAudioAttachment(input.prompt)
            ? "Audio terlampir tapi belum bisa dipotong di browser ini; narasi memakai suara browser (id-ID)."
            : "Tanpa file audio: narasi memakai suara browser (speechSynthesis, id-ID). Tidak perlu kunci ElevenLabs.",
      });
      lunexaRules = lunexaSection(narrations, checklist || null);
      plan = checklist || null;
    }
    // Only the deep modes add a planning call: an extra call on every build doubled the run time
    // and made long runs get cut off ("Sambungan ke server terputus"). Lunexa's skill read replaces it.
    const shouldPlan = !lunexa && (mode.id === "thinking" || mode.id === "agent");

    if (shouldPlan) {
      send({
        type: "stage",
        id: "analysis",
        status: "active",
        detail: "Master Architect menyusun blueprint arsitektur & komponen...",
      });
      plan = await callModel(
        model,
        route!,
        mode.id === "thinking" ? "high" : "medium",
        `=== XYNN AI MASTER ARCHITECT AGENT (VAULT V3.8) ===
Tool: "${tool.name}".
Deconstruct the user's request into an actionable engineering blueprint:
1. Task Classification & Active Specialist Roles (e.g. Web 3D, 2.5D Cel-Shaded, Motion Director, Physics/Game Dev).
2. Component & Architecture Breakdown (files to create/modify).
3. Visual Design System: the look the request or the attached user skill (vault-instruction.md) sets; only when neither sets one, the XYNN default dark palette (#0A0D14) with neon accents. Responsive layout, kinetic/motion rules.\nWhen the request has a vault-instruction.md attachment, that is the user's skill: plan by it first.
4. State & Interactivity Loop (event handling, controls, loop/timeline, restart without reload).
5. Verification & Export (60 FPS test, replay/download capability if media).
Plain text only, concise numbered steps (max 8 steps). No code.`,

        userPrompt(input.prompt, files, null, history, memories),
        usage,
        onDelta("arsitektur & rencana"),
      );
      send({ type: "log", text: `Blueprint Arsitektur:\n${plan.trim()}` });
      live.tail = "";
    }
    send({
      type: "stage",
      id: "analysis",
      status: "done",
      detail: `${files.length} file (${size.toLocaleString("id-ID")} karakter) dibaca${shouldPlan ? ", blueprint arsitektur selesai disusun" : lunexa ? ", skill animasi dibaca" : ""}.`,
    });

    // 4. Autonomous Engineering Execution
    send({
      type: "stage",
      id: "processing",
      status: "active",
      detail: "Autonomous Engineer mulai menyusun kode...",
    });
    let seen = 0;
    let first = true;
    let buffer = "";
    let sheetSent = false;
    let renderStep = false;
    /** [3/4] sheet.1: the files written so far go to the browser, which draws t=0s / t=1s in a hidden preview. */
    const sendSheet = (written: BuildFile[]) => {
      sheetSent = true;
      const map = new Map(files.map((f) => [f.path, f.content]));
      for (const f of written) map.set(f.path, f.content);
      send({ type: "lunexa", step: 3, text: LUNEXA_STEPS[3], detail: "Check test render: sheet.1" });
      emit({
        type: "sheet",
        name: "sheet.1",
        files: [...map].map(([path, content]) => ({ path, content })),
      });
    };
    const write = onDelta("menulis file");
    const text = await callModel(
      model,
      route!,
      effort,
      systemPrompt(tool, files.length === 0, input.prompt, plugins.section + lunexaRules),
      // The vault is already in the system prompt; send it once.
      userPrompt(splitVault(input.prompt).request, files, plan, history, memories),
      usage,
      (c) => {
        if (first) {
          first = false;
          send({
            type: "stage",
            id: "processing",
            status: "done",
            detail: `Respons pertama diterima dalam ${((Date.now() - started) / 1000).toFixed(1)} dtk.`,
          });
          send({ type: "stage", id: "files", status: "active" });
        }
        write(c);
        buffer += c;
        const headers = [...buffer.matchAll(/=== FILE: ([^\n=]+?) ===/g)];
        for (let i = seen; i < headers.length; i++)
          send({ type: "file", path: (headers[i]?.[1] ?? "").trim() });
        seen = headers.length;
        if (lunexa && !sheetSent) {
          const done = completedFiles(buffer);
          if (sheetReady(done)) sendSheet(done);
        }
        if (lunexa && sheetSent && !renderStep) {
          renderStep = true;
          send({ type: "lunexa", step: 4, text: LUNEXA_STEPS[4] });
        }
        live.files = seen;
        emit({ type: "progress", chars: live.chars, files: seen, phase: live.phase });
      },
      input.images,
    );
    if (first) throw new Error("EMPTY_RESPONSE");

    // 5. Files Parsing & Validation
    let produced = parseFiles(text);
    const question = parseSection(text, "ASK");
    if (produced.length === 0 && question) {
      const back = cost - chatPrice;
      if (back > 0) {
        const { data, error } = await supabaseAdmin.rpc("apply_credit_delta", {
          _user_id: input.userId,
          _amount: back,
          _kind: "refund",
          _description: "Refund: AI bertanya dulu, belum membangun",
          _project_id: project.id,
        });
        if (!error) {
          charged = chatPrice;
          send({ type: "balance", balance: data });
        }
      }
      for (const id of ["files", "save", "check"] as const) {
        send({
          type: "stage",
          id,
          status: "skipped",
          detail: "AI bertanya dulu sebelum membangun.",
        });
      }
      await say(question, "done");
      const seconds = Math.round((Date.now() - started) / 100) / 10;
      send({ type: "reply", text: question, asked: true });
      send({
        type: "stage",
        id: "result",
        status: "done",
        detail: `AI butuh jawaban Anda. Hanya ${charged} kredit dipakai.`,
      });
      send({
        type: "done",
        kind: "chat",
        files: [],
        changes: [],
        summary: "",
        issues: [],
        seconds,
        tokensIn: usage.input,
        tokensOut: usage.output,
      });
      await finish("needs_input", question.slice(0, 400), []);
      await supabaseAdmin.from("projects").update({ status: "draft" }).eq("id", project.id);
      return;
    }
    if (produced.length === 0) {
      return await fail(
        { type: "stage", id: "files", status: "error" },
        "Model tidak mengembalikan file yang bisa dibaca.",
      );
    }
    let summary = parseSection(text, "SUMMARY");
    send({
      type: "stage",
      id: "files",
      status: "done",
      detail: `${produced.length} file: ${produced.map((f) => f.path).join(", ")}`,
    });

    const merge = (base: BuildFile[], changes: BuildFile[]) => {
      const map = new Map(base.map((f) => [f.path, f.content]));
      for (const f of changes) map.set(f.path, f.content);
      return [...map].map(([path, content]) => ({ path, content }));
    };
    let merged = merge(files, produced);
    if (lunexa && !sheetSent) {
      // The model did not write scene.js first: the test render uses the finished files instead.
      sendSheet(produced);
      send({ type: "lunexa", step: 4, text: LUNEXA_STEPS[4] });
    }

    // 7. Quality Inspection & Autonomous Self-Healing Loop
    send({ type: "stage", id: "check", status: "active" });
    let issues = detectIssues(merged, tool.kind);
    let reviewNote = "";

    // Otomatis memperbaiki jika mode agent ATAU jika ditemukan isu kode/broken import
    if (mode.id === "agent" || issues.length > 0) {
      live.tail = "";
      send({
        type: "log",
        text: issues.length
          ? `Self-Healing aktif: Memperbaiki ${issues.length} masalah terdeteksi...`
          : "Quality Inspector melakukan review kode menyeluruh...",
      });
      const review = await callModel(
        model,
        route!,
        "medium",
        `You are the Quality & Self-Healing Inspector of XYNN AI.
Review the project files for syntax errors, missing imports, broken references, unclosed tags, or unmet requirements.
If anything must be fixed, return ONLY the corrected complete files.
If nothing needs fixing, reply with exactly NO_CHANGES.
${FORMAT_RULES}`,
        `${userPrompt(input.prompt, merged, null, "")}\n\nAutomatic checks found:\n${issues.length ? issues.join("\n") : "nothing"}`,
        usage,
        onDelta("quality review & repair"),
      );
      const fixes = parseFiles(review);
      if (fixes.length > 0) {
        merged = merge(merged, fixes);
        produced = merge(produced, fixes);
        issues = detectIssues(merged, tool.kind);
        const note = parseSection(review, "SUMMARY");
        if (note) summary = `${summary}\n${note}`.trim();
        reviewNote = ` Self-healing memperbaiki ${fixes.length} file otomatis.`;
      } else {
        reviewNote = " Quality Inspector: kode siap dijalankan.";
      }
    }
    send({
      type: "stage",
      id: "check",
      status: "done",
      detail:
        (issues.length
          ? `${issues.length} catatan: ${issues.join(" ")}`
          : "Semua berkas lolos uji kualitas.") + reviewNote,
    });
    // 6. Save
    send({ type: "stage", id: "save", status: "active" });
    const changes = fileChanges(files, produced);
    const { error: saveError } = await supabaseAdmin.from("project_files").upsert(
      produced.map((f) => ({
        project_id: project.id,
        user_id: input.userId,
        path: f.path,
        content: f.content,
      })),
      { onConflict: "project_id,path" },
    );
    if (saveError) throw new Error(saveError.message);
    send({
      type: "stage",
      id: "save",
      status: "done",
      detail: `${produced.length} file disimpan ke proyek.`,
    });

    if (lunexa)
      send({
        type: "lunexa",
        step: 4,
        text: LUNEXA_STEPS[4],
        detail: "Siap di preview: [Putar Ulang] dan [Export MP4] (MediaRecorder, 60 FPS; WebM bila browser tidak bisa MP4).",
      });
    // 8. Result
    const seconds = Math.round((Date.now() - started) / 100) / 10;
    const lean: FileChange[] = changes.map(({ path, status, added, removed }) => ({
      path,
      status,
      added,
      removed,
    }));
    const made = lean.filter((c) => c.status === "new").length;
    const headline = `Build selesai: ${made} file baru, ${lean.length - made} file diubah.`;
    await say(
      [headline, summary, issues.length ? `Perlu dicek: ${issues.join(" ")}` : ""]
        .filter(Boolean)
        .join("\n\n"),
      "done",
    );
    send({
      type: "stage",
      id: "result",
      status: "done",
      detail: `Selesai dalam ${seconds} dtk.${servedBy()}`,
    });
    send({
      type: "done",
      kind: "build",
      files: produced.map((f) => f.path),
      changes: lean,
      summary,
      issues,
      seconds,
      tokensIn: usage.input,
      tokensOut: usage.output,
    });
    await supabaseAdmin
      .from("projects")
      .update({ status: "ready", prompt: input.prompt })
      .eq("id", project.id);
    await finish(issues.length ? "done_with_issues" : "done", summary, changes);
    remember(
      [
        headline,
        summary,
        `Files: ${lean.map((c) => `${c.path} (${c.status})`).join(", ")}`,
        plan ? `Plan:\n${plan.slice(0, 1200)}` : "",
        reviewNote.trim(),
        issues.length ? `Open issues: ${issues.join(" ")}` : "",
      ]
        .filter(Boolean)
        .join("\n"),
    );
  } catch (error) {
    await fail({ type: "stage", id: "processing", status: "error" }, safeMessage(error));
  }
}
