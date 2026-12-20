/** Shared by the server memory engine and the /mem panel: what one project memory looks like. */
export const MEMORY_KINDS = ["preference", "architecture", "bugfix", "decision"] as const;
export type MemoryKind = (typeof MEMORY_KINDS)[number];

export interface ProjectMemory {
  id: string;
  kind: MemoryKind;
  summary: string;
  created_at: string;
}

/** How many memories go back into the prompt, and their total size (~4 chars per token, ≈ 450 tokens). */
export const MEMORY_RECALL_LIMIT = 12;
export const MEMORY_PROMPT_CHARS = 1800;
/** One memory is one or two short sentences. */
export const MEMORY_SUMMARY_CHARS = 220;

export const MEMORY_HEADER = "=== RECALLED PROJECT MEMORIES (CLAUDE-MEM) ===";

/** The block put in the prompt; newest first, cut so the whole block stays inside the token budget. */
export function formatMemories(memories: Pick<ProjectMemory, "kind" | "summary">[]): string {
  if (memories.length === 0) return "";
  const lines: string[] = [];
  let size = MEMORY_HEADER.length;
  for (const m of memories.slice(0, MEMORY_RECALL_LIMIT)) {
    const line = `- [${m.kind}]: ${m.summary}`;
    if (size + line.length + 1 > MEMORY_PROMPT_CHARS) break;
    lines.push(line);
    size += line.length + 1;
  }
  return lines.length ? `${MEMORY_HEADER}\n${lines.join("\n")}` : "";
}

/**
 * Reads the extractor's answer: one line "kind: summary", or NONE.
 * Anything else (chatter, several lines, unknown kind) is treated as nothing worth keeping.
 */
export function parseExtraction(text: string): { kind: MemoryKind; summary: string } | null {
  const line = text
    .replace(/```[a-z]*\n?|```/gi, "")
    .trim()
    .split("\n")
    .map((l) => l.trim())
    .find(Boolean);
  if (!line || /^none\b/i.test(line)) return null;
  const m = /^[-*\s]*\[?(preference|architecture|bugfix|decision)\]?\s*[:\-–]\s*(.+)$/i.exec(line);
  if (!m) return null;
  const summary = m[2]!.replace(/\s+/g, " ").trim();
  if (summary.length < 12) return null;
  const cut =
    summary.length > MEMORY_SUMMARY_CHARS
      ? `${summary.slice(0, MEMORY_SUMMARY_CHARS - 1).trimEnd()}…`
      : summary;
  return { kind: m[1]!.toLowerCase() as MemoryKind, summary: cut };
}

/** Normalised text for spotting a memory that is already saved. */
export function sameMemory(a: string, b: string): boolean {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, "")
      .replace(/\s+/g, " ")
      .trim();
  return norm(a) === norm(b);
}

const TECH_HINT =
  /\b(bug|error|fix|perbaik|gagal|crash|undefined|null|import|three|canvas|webgl|api|database|tabel|schema|arsitektur|struktur|framework|library|versi|rasio|layout|warna|font|tema|gaya|style|desain|design|selalu|jangan|harus|pakai|gunakan|use|always|never|prefer|ganti|ubah|tambah|hapus|mobile|desktop|9:16|16:9|fps|komponen|component|file|folder|engine|shader|animasi|animation|karakter|character)\b/i;

/** Cheap pre-filter so plain small talk never costs a model call. */
export function worthExtracting(
  kind: "build" | "chat" | "plan",
  prompt: string,
  reply: string,
): boolean {
  if (kind === "build") return true;
  const text = `${prompt}\n${reply}`;
  if (prompt.trim().length < 12) return false;
  return TECH_HINT.test(text);
}
