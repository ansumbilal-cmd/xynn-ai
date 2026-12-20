import { generateChatCompletion } from "@lovable.dev/ai-gateway";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  MEMORY_KINDS,
  MEMORY_RECALL_LIMIT,
  formatMemories,
  parseExtraction,
  sameMemory,
  worthExtracting,
  type ProjectMemory,
} from "./memory";

/** Model for the background extractor: small and cheap, the platform pays for it, never the user. */
const EXTRACT_MODEL = "google/gemini-3.1-flash-lite";
const EXTRACT_TIMEOUT_MS = 20_000;
/** Older memories beyond this are pruned so a project's memory stays a short list. */
const KEEP_PER_PROJECT = 40;

interface MemoryRow extends ProjectMemory {
  project_id: string;
  user_id: string;
}

// `project_memories` is not in the generated Supabase types until Lovable regenerates them after
// the migration; this narrow view keeps the rest of the client typed.
type Result<T> = Promise<{ data: T | null; error: { code?: string; message: string } | null }>;
interface Query<T> extends PromiseLike<Awaited<Result<T>>> {
  select(cols: string): Query<T>;
  eq(col: string, value: string): Query<T>;
  order(col: string, opts: { ascending: boolean }): Query<T>;
  limit(n: number): Query<T>;
  range(from: number, to: number): Query<T>;
  in(col: string, values: string[]): Query<T>;
}
interface MemoryTable {
  select(cols: string): Query<MemoryRow[]>;
  insert(row: Omit<MemoryRow, "id" | "created_at">): Query<MemoryRow[]>;
  delete(): Query<MemoryRow[]>;
}
const memories = () =>
  (supabaseAdmin as unknown as { from(t: "project_memories"): MemoryTable }).from(
    "project_memories",
  );

/** Until this time the table is known to be missing; rechecked every minute so memory turns on by itself. */
let missingUntil = 0;
const memoryOff = () => Date.now() < missingUntil;
/** Before the migration runs the table does not exist: memory is then simply off, builds keep working. */
function tableMissing(error: { code?: string; message: string } | null): boolean {
  if (!error) return false;
  const missing =
    error.code === "42P01" || error.code === "PGRST205" || /project_memories/.test(error.message);
  if (missing) {
    if (!memoryOff())
      console.warn(
        "[memory] table public.project_memories is missing; memory is off until it exists",
      );
    missingUntil = Date.now() + 60_000;
  }
  return missing;
}

/** The newest memories of a project, newest first. */
export async function listProjectMemories(
  projectId: string,
  userId: string,
  limit = MEMORY_RECALL_LIMIT,
): Promise<ProjectMemory[]> {
  if (memoryOff()) return [];
  const { data, error } = await memories()
    .select("id, kind, summary, created_at")
    .eq("project_id", projectId)
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) {
    if (!tableMissing(error)) console.error("[memory] load failed", error.message);
    return [];
  }
  return (data ?? []).filter((m) => (MEMORY_KINDS as readonly string[]).includes(m.kind));
}

/**
 * The prompt block of recalled memories for this project (max ~450 tokens), or "" when there are none.
 * Never throws: a memory problem must not stop a build.
 */
export async function loadProjectMemories(projectId: string, userId: string): Promise<string> {
  try {
    return formatMemories(await listProjectMemories(projectId, userId));
  } catch (error) {
    console.error("[memory] load crashed", error);
    return "";
  }
}

const EXTRACT_SYSTEM = `You are the long-term memory of an AI app builder. From ONE finished turn between a user and the builder, decide whether it contains something the builder must remember in future sessions of this project:
- preference: a lasting wish about look, style, language, tone or behaviour ("always dark theme", "characters in flashlight lighting").
- architecture: a structural or technical choice (library and version, file layout, aspect ratio, engine, data model).
- bugfix: a bug that was fixed and how to avoid it coming back.
- decision: a product decision (a feature kept, dropped or changed on purpose).
Reply with exactly ONE line in this format:
kind: summary
where kind is preference, architecture, bugfix or decision and summary is one or two short, concrete sentences (max 200 characters) in the user's language, written as a rule for the future.
If the turn holds nothing lasting (small talk, a question answered, a one-off tweak, something already in the known memories), reply with exactly: NONE`;

/**
 * Background step after a turn: keeps at most one short memory when the turn decided something lasting.
 * Plain conversation saves nothing. Never throws.
 */
export async function extractAndSaveMemory(
  userId: string,
  projectId: string,
  prompt: string,
  assistantReply: string,
  kind: "build" | "chat" | "plan" = "build",
): Promise<void> {
  if (!worthExtracting(kind, prompt, assistantReply)) return;
  const known = await listProjectMemories(projectId, userId, 20);
  if (memoryOff()) return;

  const user = [
    known.length
      ? `Known memories (do not repeat):\n${known.map((m) => `- [${m.kind}]: ${m.summary}`).join("\n")}`
      : "Known memories: none",
    `User message:\n${prompt.slice(0, 2500)}`,
    `Builder reply (${kind}):\n${assistantReply.slice(0, 3500)}`,
  ].join("\n\n");

  let text = "";
  try {
    const call = generateChatCompletion({
      model: EXTRACT_MODEL,
      messages: [
        { role: "system", content: EXTRACT_SYSTEM },
        { role: "user", content: user },
      ],
    } as never) as Promise<{ choices?: { message?: { content?: unknown } }[] }>;
    const res = await Promise.race([
      call,
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("MEMORY_TIMEOUT")), EXTRACT_TIMEOUT_MS),
      ),
    ]);
    const content = res.choices?.[0]?.message?.content;
    text = typeof content === "string" ? content : "";
  } catch (error) {
    console.warn("[memory] extraction skipped", error instanceof Error ? error.message : error);
    return;
  }

  const found = parseExtraction(text);
  if (!found) return;
  if (known.some((m) => sameMemory(m.summary, found.summary))) return;

  const { error } = await memories().insert({
    project_id: projectId,
    user_id: userId,
    kind: found.kind,
    summary: found.summary,
  });
  if (error) {
    if (!tableMissing(error)) console.error("[memory] save failed", error.message);
    return;
  }
  console.info("[memory] saved", JSON.stringify({ projectId, kind: found.kind }));
  await pruneProjectMemories(projectId, userId);
}

async function pruneProjectMemories(projectId: string, userId: string): Promise<void> {
  const { data } = await memories()
    .select("id")
    .eq("project_id", projectId)
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .range(KEEP_PER_PROJECT, KEEP_PER_PROJECT + 200);
  const old = (data ?? []).map((r) => r.id);
  if (old.length) await memories().delete().in("id", old);
}
