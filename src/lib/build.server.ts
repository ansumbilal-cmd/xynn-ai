import {
  GatewayError,
  streamChatCompletion,
  streamMessage,
  streamResponse,
} from "@lovable.dev/ai-gateway";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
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
import { buildGeminiSkillPrompt, routeGeminiSkills } from "./gemini-skills";

type Emit = (event: BuildEvent) => void;
type Effort = "low" | "medium" | "high";

export interface BuildFile {
  path: string;
  content: string;
}

const FILE_RE = /=== FILE: ([^\n=]+?) ===\r?\n([\s\S]*?)\r?\n=== END FILE ===/g;
const PATH_RE = /^[A-Za-z0-9_][A-Za-z0-9_./-]{0,80}$/;
/** Every Gemini name a plan row may store. Which one a user gets is set per plan in plans.gemini_slug. */
const GEMINI_SLUGS = [
  "google/gemini-3.1-flash-lite",
  "google/gemini-3.5-flash",
  "google/gemini-3.8-flash",
  "google/gemini-4-argon",
  "google/gemini-4-carbon",
  "google/gemini-4-hydrogen",
] as const;
type GeminiSlug = (typeof GEMINI_SLUGS)[number];

/** The model name the owner's own Google key serves for each plan slug, so Gemini runs without platform quota.
 * A plan with no entry here runs through the Lovable AI gateway under its own name. */
const DIRECT_MODEL: Partial<Record<GeminiSlug, string>> = {
  "google/gemini-3.1-flash-lite": "gemini-3.1-flash-lite",
  "google/gemini-3.5-flash": "gemini-3.5-flash",
  "google/gemini-3.8-flash": "gemini-3-flash-preview",
  "google/gemini-4-hydrogen": "gemini-3.5-flash",
  "google/gemini-4-carbon": "gemini-3-flash-preview",
};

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
  const slug = GEMINI_SLUGS.find((s) => s === plan?.gemini_slug) ?? "google/gemini-3.1-flash-lite";
  return {
    planId: plan?.id ?? "free",
    planName: plan?.name ?? "Free",
    models: plan?.models ?? ["gemini"],
    geminiSlug: slug,
    geminiLabel: slug.replace("google/", "").replace(/-/g, " "),
    dailyCredits: plan?.daily_credits ?? 0,
    monthlyCredits: plan?.monthly_credits ?? 0,
    watermark: plan?.watermark ?? true,
  };
}

/** May this plan run this model? */
export function modelAllowed(models: string[], modelId: string): boolean {
  return models.includes(modelId);
}

interface Usage {
  input: number;
  output: number;
}

async function callModel(
  model: ModelDef,
  geminiSlug: GeminiSlug,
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
      else if (ev.type === "message_start") usage.input += ev.message.usage.input_tokens;
      else if (ev.type === "message_delta") usage.output += ev.usage.output_tokens;
    }
    return text;
  }

  const content = images.length
    ? [
        { type: "text" as const, text: user },
        ...images.map((url) => ({ type: "image_url" as const, image_url: { url } })),
      ]
    : user;
  // The owner's own Google key runs Gemini first, so Gemini keeps working when the platform's AI quota is empty.

  // The owner's own Google key runs Gemini first when Google serves that model; otherwise, or when Google refuses, the gateway runs it.
  const key = process.env["GEMINI_API_KEY"];
  const direct = DIRECT_MODEL[geminiSlug];
  if (key && direct) {
    try {
      await geminiDirect(key, direct, system, content, effort, usage, push);
      return text;
    } catch (error) {
      console.error(
        "[build] gemini direct failed, using gateway",
        error instanceof Error ? error.message : error,
      );
      if (text) throw error; // part of the answer was already delivered: do not run it twice
    }
  }

  const stream = await streamChatCompletion({
    model: geminiSlug,
    messages: [
      { role: "system", content: system },
      { role: "user", content },
    ],
    stream_options: { include_usage: true },
    ...(effort ? { reasoning_effort: effort } : {}),
  });
  for await (const ev of stream) {
    if (!("choices" in ev)) continue;
    if (ev.usage) {
      usage.input += ev.usage.prompt_tokens;
      usage.output += ev.usage.completion_tokens;
    }
    const chunk = ev.choices[0]?.delta?.content;
    if (typeof chunk === "string" && chunk) push(chunk);
  }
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
): Promise<void> {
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
    throw new Error(`Google answered ${res.status}: ${(await res.text()).slice(0, 400)}`);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let got = false;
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
        choices?: { delta?: { content?: unknown } }[];
        usage?: { prompt_tokens?: number; completion_tokens?: number } | null;
        error?: { message?: string };
      };
      try {
        ev = JSON.parse(payload) as typeof ev;
      } catch {
        continue;
      }
      if (ev.error) throw new Error(`Google stream error: ${ev.error.message ?? "unknown"}`);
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
  if (!got) throw new Error("Google returned no text");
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

function systemPrompt(tool: ToolDef, firstBuild: boolean, prompt?: string): string {
  const base = `=== XYNN AI MASTER VAULT V3.8 ACTIVE ===
You are the autonomous engineering core of XYNN AI Creative Studio. Tool: ${tool.name}. ${tool.brief}
Follow the Master Directive:
1. Accuracy and deep requirement understanding over hasty output.
2. Production-grade visual design: dark navy (#0A0D14), electric cyan/violet accents, refined typography, and glassmorphism.
3. Complete implementation: write full working code, zero placeholders, zero truncated files.
4. Clean sandboxed execution: responsive for mobile and wide screens; no localStorage, cookies, or popup dialogs.
Write user-facing text in the language of the user's request.`;

  const skills = prompt ? buildGeminiSkillPrompt(tool, prompt, !firstBuild) : null;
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
${FORMAT_RULES}`;
  }

  return `${base}
When project files already exist, continue from them: change only what the request needs and keep everything else working. Do not rebuild from scratch.${ask}
${skills?.prompt ?? ""}
${FORMAT_RULES}`;
}

function talkPrompt(tool: ToolDef, kind: "chat" | "plan"): string {
  const base = `=== XYNN AI MASTER VAULT V3.8 ORCHESTRATOR ===
You are the Master Orchestrator and Consultation Specialist of XYNN AI Studio for the tool "${tool.name}".
Answer in the language of the user's message. You can inspect project files and previous conversation.
You cannot change files in this mode: do not output file blocks.`;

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
): string {
  const parts: string[] = [];
  if (files.length > 0) {
    parts.push("Current project files:");
    for (const f of files) parts.push(`=== FILE: ${f.path} ===\n${f.content}\n=== END FILE ===`);
    parts.push(
      "Apply the request below to this project. Return only files you create or change, complete.",
    );
  }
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
  if (error instanceof Error && error.message.startsWith("Google"))
    return `Gemini (kunci Google) gagal: ${error.message.slice(0, 200)}`;
  return "Terjadi kesalahan di server.";
}

/** Price of a chat or plan turn; the owner can change it in app_settings without a code change. */
