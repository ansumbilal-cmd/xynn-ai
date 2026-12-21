import type { BuildEvent, StageId } from "./catalog";

export type StageState = { status: "active" | "done" | "error" | "skipped"; detail?: string };

export interface RunView {
  stages: Partial<Record<StageId, StageState>>;
  files: string[];
  logs: string[];
  /** Lunexa pipeline steps, latest text per step (1-4). */
  lunexa: { step: number; text: string; detail?: string }[];
}

/** Fold the events of one run, live or read back from its saved row, into what the screen shows. */
export function reduceEvents(events: BuildEvent[]): RunView {
  const view: RunView = { stages: {}, files: [], logs: [], lunexa: [] };
  for (const e of events) {
    if (e.type === "stage")
      view.stages[e.id] = { status: e.status, ...(e.detail ? { detail: e.detail } : {}) };
    else if (e.type === "file" && !view.files.includes(e.path)) view.files.push(e.path);
    else if (e.type === "log") view.logs.push(e.text);
    else if (e.type === "lunexa") {
      const row = { step: e.step, text: e.text, ...(e.detail ? { detail: e.detail } : {}) };
      const i = view.lunexa.findIndex((r) => r.step === e.step);
      if (i >= 0) view.lunexa[i] = row;
      else view.lunexa.push(row);
    }
  }
  return view;
}

const ATTACH_RE = /\n\n=== LAMPIRAN: ([^\n=]+) ===\n[\s\S]*?(?=\n\n=== LAMPIRAN: |$)/g;

/** Attached text files travel inside the message; the thread shows them as chips, not as a wall of text. */
export function withAttachments(text: string, files: { name: string; content: string }[]): string {
  return text + files.map((f) => `\n\n=== LAMPIRAN: ${f.name} ===\n${f.content}`).join("");
}

export function splitAttachments(content: string): { text: string; names: string[] } {
  const names: string[] = [];
  const text = content.replace(ATTACH_RE, (_m, name: string) => {
    names.push(name.trim());
    return "";
  });
  return { text: text.trim(), names };
}

export interface SlashCommand {
  id: string;
  label: string;
  hint: string;
  /** Small tag shown next to the command, for example "SKILL" for Plugin Hub skills. */
  badge?: string;
  /** Text put in the message box when picked, instead of running a built-in action. */
  insert?: string;
}

/** What typing "/" in the message box offers. */
export const SLASH_COMMANDS: SlashCommand[] = [
  { id: "build", label: "Mode Build", hint: "AI menulis dan mengubah file" },
  { id: "chat", label: "Mode Chat", hint: "Tanya jawab, file tidak diubah" },
  { id: "plan", label: "Mode Plan", hint: "AI menyusun rencana dulu" },
  { id: "file", label: "Lampirkan file atau foto", hint: "Pilih dari perangkat" },
  { id: "mic", label: "Dikte suara", hint: "Bicara, lalu jadi teks" },
  { id: "preview", label: "Buka Preview", hint: "Lihat hasilnya" },
  { id: "changes", label: "Buka Changes", hint: "File yang diubah AI" },
  { id: "kode", label: "Buka Kode", hint: "Lihat dan edit file" },
  { id: "perbaiki", label: "Perbaiki masalah", hint: "Mulai pesan perbaikan" },
  { id: "jelaskan", label: "Jelaskan proyek ini", hint: "Tanya di mode Chat" },
  { id: "mem", label: "Memori proyek", hint: "Lihat memori aktif AI (gratis)" },
  { id: "mem-clear", label: "Reset memori proyek", hint: "Hapus memori, mulai konteks dari nol" },
];

/** The text typed after "/" while the message is still only a command, otherwise null. */
export function slashQuery(value: string): string | null {
  return /^\/\S*$/.test(value) ? value.slice(1).toLowerCase() : null;
}

/** Commands matching the typed text, built-ins plus any extra (Plugin Hub skills); those starting with it come first. */
export function filterCommands(query: string, extraCommands: SlashCommand[] = []): SlashCommand[] {
  const builtIn = new Set(SLASH_COMMANDS.map((c) => c.id));
  const all = [...SLASH_COMMANDS, ...extraCommands.filter((c) => !builtIn.has(c.id))];
  const hit = all.filter((c) => c.id.includes(query) || c.label.toLowerCase().includes(query));
  return [
    ...hit.filter((c) => c.id.startsWith(query)),
    ...hit.filter((c) => !c.id.startsWith(query)),
  ];
}

/** Credits left as a share of the plan's quota, 0 to 100; null while either number is unknown. */
export function creditPercent(
  balance: number | undefined,
  quota: number | undefined,
): number | null {
  if (balance === undefined || !quota || quota <= 0) return null;
  return Math.max(0, Math.min(100, Math.floor((balance / quota) * 100)));
}
