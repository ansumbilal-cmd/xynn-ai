// Gemini versions the user can pick, chat model commands, and "AI Otomatis" routing.
// Client-safe (no server imports): the AI Model page, the chat box and the build server all read this file,
// so the cost the screen shows before a build is the cost the server charges.
//
// Facts below were checked on 2026-12-18:
// - Lovable AI gateway catalog (GET /v1/models): google/gemini-3.1-flash-lite, google/gemini-3.8-flash and
//   google/gemini-4-hydrogen are active; google/gemini-3.5-flash is deprecated (replaced by 3.8 Flash);
//   google/gemini-3.6-flash is listed under retired_models; google/gemini-3.1-flash is rejected as "invalid model".
// - Google: gemini-3.6-flash still exists on Google's own API, but Google Cloud blocks new and inactive projects
//   since 2026-11-19 and shuts it down on 2027-01-28. There is no model called "Gemini 3.1 Flash", only 3.1 Flash-Lite.

export type ModeKey = "fast" | "standard" | "thinking";
export type CatalogStatus = "active" | "deprecated" | "retired" | "not_found";
export type Availability = "available" | "deprecated" | "key_only" | "unavailable";
export type Tier = "light" | "balanced" | "strong";

export interface GeminiVersion {
  /** Stable ID used in settings and in the model registry (the gateway slug form). */
  id: string;
  /** Real model name. */
  label: string;
  /** Name the owner asked for in the brief, when it differs from the real name. */
  requestedAs?: string;
  provider: "Google";
  /** Exact ID on the Lovable AI gateway, or null when the gateway does not serve this model. */
  gatewayId: string | null;
  /** Exact ID on Google's own Gemini API, or null when Google has no such model. */
  directId: string | null;
  catalogStatus: CatalogStatus;
  note: string;
  /** Google's own free tier (only relevant with the owner's GEMINI_API_KEY). null = not verified. */
  googleFreeTier: boolean | null;
  freeTierSource?: string;
  /** XYNN credits per build, by Gemini build mode. null = model cannot be used, so no price. */
  credits: Record<ModeKey, number> | null;
  /** How the credits were set. */
  creditBasis: string;
  tier: Tier;
  /** Names a chat command may use for this model (compared after normalize()). */
  aliases: string[];
}

export const GEMINI_VERSIONS: GeminiVersion[] = [
  {
    id: "google/gemini-3.1-flash",
    label: "Gemini 3.1 Flash",
    provider: "Google",
    gatewayId: null,
    directId: null,
    catalogStatus: "not_found",
    note: "Model ini tidak ada di Gemini API maupun Lovable AI gateway (gateway menolak: invalid model). Yang ada: Gemini 3.1 Flash-Lite.",
    googleFreeTier: null,
    credits: null,
    creditBasis: "Tidak ada harga karena modelnya tidak ada.",
    tier: "light",
    aliases: ["gemini 3.1 flash", "3.1 flash", "gemini 3.1"],
  },
  {
    id: "google/gemini-3.1-flash-lite",
    label: "Gemini 3.1 Flash-Lite",
    provider: "Google",
    gatewayId: "google/gemini-3.1-flash-lite",
    directId: "gemini-3.1-flash-lite",
    catalogStatus: "active",
    note: "Model paling hemat. Cocok untuk perubahan kecil dan halaman sederhana.",
    googleFreeTier: true,
    freeTierSource:
      "ai.google.dev, halaman model Gemini 3.1 Flash-Lite (Free Tier: free of charge)",
    credits: { fast: 1, standard: 2, thinking: 3 },
    creditBasis: "Harga token gateway 0,4× Gemini 3.8 Flash.",
    tier: "light",
    aliases: [
      "gemini 3.1 flash lite",
      "3.1 flash lite",
      "gemini flash lite",
      "flash lite",
      "3.1 lite",
    ],
  },
  {
    id: "google/gemini-3.5-flash",
    label: "Gemini 3.5 Flash",
    provider: "Google",
    gatewayId: "google/gemini-3.5-flash",
    directId: "gemini-3.5-flash",
    catalogStatus: "deprecated",
    note: "Masih bisa dipakai, tapi gateway menandainya usang dan menggantinya dengan Gemini 3.8 Flash.",
    googleFreeTier: null,
    credits: { fast: 5, standard: 10, thinking: 14 },
    creditBasis: "Harga token gateway 2,4× Gemini 3.8 Flash.",
    tier: "balanced",
    aliases: ["gemini 3.5 flash", "3.5 flash", "gemini 3.5"],
  },
  {
    id: "google/gemini-3.6-flash",
    label: "Gemini 3.6 Flash",
    provider: "Google",
    gatewayId: null,
    directId: "gemini-3.6-flash",
    catalogStatus: "retired",
    note: "Sudah dipensiunkan di Lovable AI gateway. Hanya bisa lewat kunci Google sendiri (GEMINI_API_KEY), dan Google memblokir proyek baru sejak 19 Nov 2026 serta mematikannya 28 Jan 2027.",
    googleFreeTier: null,
    credits: { fast: 2, standard: 4, thinking: 6 },
    creditBasis:
      "Estimasi: gateway tidak punya harga untuk model ini; disamakan dengan Gemini 3.8 Flash.",
    tier: "balanced",
    aliases: ["gemini 3.6 flash", "3.6 flash", "gemini 3.6"],
  },
  {
    id: "google/gemini-3.8-flash",
    label: "Gemini 3.8 Flash",
    provider: "Google",
    gatewayId: "google/gemini-3.8-flash",
    directId: "gemini-3.8-flash",
    catalogStatus: "active",
    note: "Flash terbaru. Seimbang antara kecepatan, kualitas dan biaya.",
    googleFreeTier: true,
    freeTierSource: "Firebase AI Logic docs: gemini-3.8-flash, billing not required",
    credits: { fast: 2, standard: 4, thinking: 6 },
    creditBasis: "Harga dasar (sama dengan harga Gemini sebelumnya).",
    tier: "balanced",
    aliases: ["gemini 3.8 flash", "3.8 flash", "gemini 3.8"],
  },
  {
    id: "google/gemini-4-hydrogen",
    label: "Gemini 4 Hydrogen",
    requestedAs: "Hydrogen 4",
    provider: "Google",
    gatewayId: "google/gemini-4-hydrogen",
    directId: "gemini-4-hydrogen",
    catalogStatus: "active",
    note: "Generasi Gemini 4. Lebih kuat untuk 3D, animasi dan proyek banyak file.",
    googleFreeTier: true,
    freeTierSource: "Firebase AI Logic docs: gemini-4-hydrogen, billing not required",
    credits: { fast: 4, standard: 8, thinking: 12 },
    creditBasis: "Harga token gateway 2× Gemini 3.8 Flash.",
    tier: "strong",
    aliases: [
      "hydrogen 4",
      "gemini 4 hydrogen",
      "gemini hydrogen",
      "gemini hydrogen 4",
      "hydrogen",
      "4 hydrogen",
    ],
  },
];

export function getVersion(id: string | null | undefined): GeminiVersion | undefined {
  return GEMINI_VERSIONS.find((v) => v.id === id);
}

/** Credits for one build on this Gemini version; falls back to the mode's own price for versions with no table. */
export function versionCost(
  versionId: string | null | undefined,
  mode: string,
  modePrice: number,
): number {
  const v = getVersion(versionId);
  const table = v?.credits;
  if (!table) return modePrice;
  return table[mode as ModeKey] ?? modePrice;
}

// ---------- Availability ----------

export interface AvailabilityContext {
  /** Model IDs the gateway lists right now; null when the listing could not be read. */
  gatewayIds: Set<string> | null;
  /** The server has the owner's GEMINI_API_KEY. */
  hasDirectKey: boolean;
}

export interface VersionAvailability {
  status: Availability;
  selectable: boolean;
  reason: string;
  /** Route the build will use first. */
  route: "gateway" | "google-direct" | null;
}

export function availabilityOf(v: GeminiVersion, ctx: AvailabilityContext): VersionAvailability {
  if (v.catalogStatus === "not_found")
    return { status: "unavailable", selectable: false, reason: v.note, route: null };
  const onGateway = !!v.gatewayId && (ctx.gatewayIds === null || ctx.gatewayIds.has(v.gatewayId));
  if (onGateway) {
    const route = ctx.hasDirectKey && v.directId ? "google-direct" : "gateway";
    if (v.catalogStatus === "deprecated")
      return { status: "deprecated", selectable: true, reason: v.note, route };
    return {
      status: "available",
      selectable: true,
      reason:
        ctx.gatewayIds === null
          ? "Daftar model gateway tidak terbaca; dianggap tersedia."
          : "Tersedia.",
      route,
    };
  }
  if (v.directId && ctx.hasDirectKey)
    return {
      status: "key_only",
      selectable: true,
      reason: `Hanya lewat kunci Google kamu (${v.directId}). Belum diuji dengan kunci itu; kalau Google menolak, build gagal dan kredit dikembalikan.`,
      route: "google-direct",
    };
  return {
    status: "unavailable",
    selectable: false,
    reason: v.gatewayId
      ? "Tidak ada di daftar model Lovable AI gateway saat ini."
      : `${v.note}${v.directId ? " Server belum punya GEMINI_API_KEY." : ""}`,
    route: null,
  };
}

// ---------- Saved selection ----------

export type Selection = "default" | "manual" | "auto";

export interface ModelPrefs {
  selection: Selection;
  /** Gemini version for manual selection. */
  version: string | null;
  locked: boolean;
  /** What was active before the last change, for "Gunakan model Gemini yang sebelumnya". */
  previous: { selection: Selection; version: string | null } | null;
  updatedAt: string | null;
}

export const DEFAULT_PREFS: ModelPrefs = {
  selection: "default",
  version: null,
  locked: false,
  previous: null,
  updatedAt: null,
};

/** Accepts anything stored and returns a valid ModelPrefs. */
export function sanitizePrefs(raw: unknown): ModelPrefs {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_PREFS };
  const r = raw as Record<string, unknown>;
  const sel = (s: unknown): Selection => (s === "manual" || s === "auto" ? s : "default");
  const ver = (v: unknown) => (typeof v === "string" && getVersion(v) ? v : null);
  const selection = sel(r["selection"]);
  const version = ver(r["version"]);
  const prev = r["previous"] as Record<string, unknown> | null | undefined;
  return {
    selection: selection === "manual" && !version ? "default" : selection,
    version,
    locked: r["locked"] === true,
    previous:
      prev && typeof prev === "object"
        ? { selection: sel(prev["selection"]), version: ver(prev["version"]) }
        : null,
    updatedAt: typeof r["updatedAt"] === "string" ? r["updatedAt"] : null,
  };
}

// ---------- AI Otomatis ----------

export interface TaskInfo {
  prompt: string;
  toolId: string;
  fileCount: number;
  mode: string;
  kind: "build" | "chat" | "plan";
  /** The last build of this project failed or finished with issues: go one tier up. */
  escalate: boolean;
}

/** 0 = simple, higher = harder. Pure, so the screen and the server get the same answer. */
export function complexityScore(t: TaskInfo): number {
  if (t.kind !== "build") return 0;
  const p = t.prompt.toLowerCase();
  let s = 0;
  if (t.toolId === "game-3d" || t.toolId === "motion-designer") s += 2;
  if (
    /(^|[^a-z0-9])(3d|three\.?js|webgl|animasi|animation|karakter|character|kamera|camera|fisika|physics|multiplayer|shader|film|sinema|cinema)(?![a-z])/.test(
      p,
    )
  )
    s += 2;
  if (
    t.toolId === "game-2d" ||
    /(^|[^a-z])(game|gim|permainan|level|dashboard|login|database|multi[- ]?halaman|multi[- ]?page)(?![a-z])/.test(
      p,
    )
  )
    s += 1;
  if (t.fileCount >= 6 || p.length > 1200) s += 1;
  if (t.mode === "thinking") s += 1;
  if (
    p.length < 140 &&
    /(^|[^a-z])(ganti|ubah|warna|teks|text|judul|title|font|typo|kecilkan|besarkan|rename|color)(?![a-z])/.test(
      p,
    )
  )
    s -= 1;
  return s;
}

const TIER_ORDER: Tier[] = ["light", "balanced", "strong"];
/** Preferred models per tier, best first. Only active models: AI Otomatis never picks a deprecated or key-only one. */
const AUTO_CHOICES: Record<Tier, string[]> = {
  light: ["google/gemini-3.1-flash-lite", "google/gemini-3.8-flash"],
  balanced: ["google/gemini-3.8-flash", "google/gemini-4-hydrogen"],
  strong: ["google/gemini-4-hydrogen", "google/gemini-3.8-flash"],
};

export function autoTier(t: TaskInfo): Tier {
  const s = complexityScore(t);
  let i = s <= 0 ? 0 : s <= 2 ? 1 : 2;
  if (t.escalate) i = Math.min(2, i + 1);
  return TIER_ORDER[i] ?? "balanced";
}

export interface Resolved {
  /** Registry ID of the model to request. */
  versionId: string;
  label: string;
  source: Selection;
  /** Why this model, in the user's language. */
  why: string;
  /** Model fallback allowed? Not when the user locked the model. */
  allowFallback: boolean;
  /** Set when the chosen model cannot run right now; the build must stop and say so (no silent switch). */
  blocked: string | null;
}

export function labelOfId(id: string): string {
  return getVersion(id)?.label ?? id.replace(/^google\//, "").replace(/-/g, " ");
}

/**
 * The single rule for "which Gemini model runs this build". planSlug is the plan's own model (plans.gemini_slug).
 * isSelectable says whether a version can run now (from availabilityOf on the server, or the same data on screen).
 */
export function resolveGemini(
  prefs: ModelPrefs,
  planSlug: string,
  task: TaskInfo,
  isSelectable: (id: string) => boolean,
): Resolved {
  const allowFallback = !prefs.locked;
  if (prefs.selection === "manual" && prefs.version) {
    const v = getVersion(prefs.version);
    const ok = isSelectable(prefs.version);
    return {
      versionId: prefs.version,
      label: v?.label ?? prefs.version,
      source: "manual",
      why: prefs.locked ? "dipilih manual dan dikunci" : "dipilih manual",
      allowFallback,
      blocked: ok
        ? null
        : `${v?.label ?? prefs.version} yang kamu pilih sedang tidak tersedia. ${v ? availabilityReasonHint(v) : ""}`.trim(),
    };
  }
  if (prefs.selection === "auto") {
    const tier = autoTier(task);
    const choice =
      AUTO_CHOICES[tier].find(isSelectable) ??
      [...AUTO_CHOICES.balanced, ...AUTO_CHOICES.strong].find(isSelectable);
    if (choice) {
      const words: Record<Tier, string> = {
        light: "tugas ringan",
        balanced: "tugas menengah",
        strong: "tugas berat (3D, animasi atau banyak file)",
      };
      return {
        versionId: choice,
        label: labelOfId(choice),
        source: "auto",
        why: `AI Otomatis: ${words[tier]}${task.escalate ? ", dinaikkan karena build sebelumnya bermasalah" : ""}`,
        allowFallback: true,
        blocked: null,
      };
    }
    // Nothing in the auto list can run: use the plan default, and say so.
    return {
      versionId: planSlug,
      label: labelOfId(planSlug),
      source: "auto",
      why: "AI Otomatis tidak menemukan model yang tersedia; memakai default paket",
      allowFallback: true,
      blocked: null,
    };
  }
  return {
    versionId: planSlug,
    label: labelOfId(planSlug),
    source: "default",
    why: "default paket",
    allowFallback,
    blocked: null,
  };
}

function availabilityReasonHint(v: GeminiVersion): string {
  if (v.catalogStatus === "retired")
    return "Model ini sudah dipensiunkan di gateway dan butuh kunci Google sendiri.";
  if (v.catalogStatus === "not_found") return v.note;
  return 'Pilih model lain di halaman AI Model atau ketik misalnya "Ganti ke Gemini 3.8 Flash".';
}

// ---------- Chat commands ----------

export type ModelCommand =
  | { type: "switch"; query: string }
  | { type: "previous" }
  | { type: "default" }
  | { type: "auto" }
  | { type: "lock" }
  | { type: "unlock" }
  | { type: "status" };

/** Lowercase, dashes and underscores to spaces, no "google"/"model" prefix, no trailing punctuation. */
export function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/[“”"'`]/g, "")
    .replace(/[-_]/g, " ")
    .replace(/[.!?,;:]+$/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(google|model|ai)\s+/, "")
    .replace(/^(google|model)\s+/, "")
    .trim();
}

const MODELISH = /(gemini|hydrogen|flash|astra|gpt|claude|sonnet|opus|carbon|argon)/;

/**
 * A message that is only a model command. Anything longer or mixed with a build request is not a command,
 * so "ganti warna ke merah" or "buat game, pakai gemini" go to the normal build.
 */
export function parseModelCommand(text: string): ModelCommand | null {
  const raw = text.trim();
  if (!raw || raw.length > 90 || raw.includes("\n")) return null;
  const t = raw
    .toLowerCase()
    .replace(/[.!?]+$/g, "")
    .replace(/^(tolong|coba|please|pls)\s+/, "")
    .replace(/\s+(dong|ya|yah|please|pls)$/, "")
    .replace(/\s+/g, " ")
    .trim();

  if (/^(kunci|lock)( (the|current))?( model)?( ini| this| sekarang)?$/.test(t))
    return { type: "lock" };
  if (/^(buka kunci|lepas kunci|unlock)( (the|current))?( model)?( ini| this)?$/.test(t))
    return { type: "unlock" };
  if (
    /^(?:(?:gunakan|pakai|aktifkan|nyalakan|ganti ke|pindah ke|mode|use|enable|switch to|turn on)\s+)?(?:(?:mode|model)\s+)?(?:ai\s+otomatis|otomatis|auto(?:matic)?(?:\s+(?:mode|model|ai|routing))?|ai\s+auto)$/.test(
      t,
    )
  )
    return { type: "auto" };
  if (
    /^(?:(?:kembali|balik|reset|ganti|pindah)(?:\s+(?:ke|to))?|gunakan|pakai|use|back to|go back to|reset to|restore)\s+(?:the\s+)?(?:model\s+)?default(?:\s+(?:paket|model|package))?$/.test(
      t,
    )
  )
    return { type: "default" };
  if (
    /^(?:gunakan|pakai|kembali ke|balik ke|ganti ke|pindah ke|use|switch back to|go back to|back to)\s+(?:the\s+)?(?:model\s+)?(?:gemini\s+)?(?:yang\s+)?(?:sebelumnya|tadi|previous(?:\s+model)?|last(?:\s+model)?)$/.test(
      t,
    )
  )
    return { type: "previous" };
  if (
    /^(?:model (?:apa|aktif)|model yang (?:aktif|dipakai)|pakai model apa|lagi pakai model apa|which model|what model|current model)(?:\s.*)?$/.test(
      t,
    )
  )
    return { type: "status" };

  const m =
    /^(?:ganti|ubah|pindah|switch|change|set)(?:\s+(?:model|ai))?(?:\s+(?:ai|model))?\s+(?:ke|jadi|menjadi|to)\s+(.+)$/.exec(
      t,
    ) ?? /^(?:gunakan|pakai|use)\s+(?:model\s+)?(.+)$/.exec(t);
  const query = m?.[1]?.trim();
  if (query && MODELISH.test(query) && query.split(" ").length <= 6)
    return { type: "switch", query };
  return null;
}

export type SwitchTarget =
  | { kind: "gemini"; version: GeminiVersion }
  | { kind: "provider"; modelId: "astra" | "sonnet" | "opus" | "gemini" }
  | { kind: "unknown"; query: string };

/** Exact match only: "Gemini 3.1 Flash" never resolves to 3.1 Flash-Lite. */
export function resolveSwitch(query: string): SwitchTarget {
  const q = normalize(query);
  for (const v of GEMINI_VERSIONS) {
    if (
      v.aliases.some((a) => normalize(a) === q) ||
      normalize(v.label) === q ||
      normalize(v.id) === q ||
      (v.directId && normalize(v.directId) === q)
    )
      return { kind: "gemini", version: v };
  }
  if (/^(gpt\s?6\s?astra|gpt\s?6|astra|gpt 6 astra|openai astra)$/.test(q))
    return { kind: "provider", modelId: "astra" };
  if (/^(claude\s+)?sonnet(\s+5\.5)?$|^claude$/.test(q))
    return { kind: "provider", modelId: "sonnet" };
  if (/^(claude\s+)?opus(\s+5\.5)?$/.test(q)) return { kind: "provider", modelId: "opus" };
  if (/^(google\s+)?gemini$/.test(q)) return { kind: "provider", modelId: "gemini" };
  return { kind: "unknown", query };
}

// ---------- Screen helpers (same rules as the server) ----------

export interface StateLike {
  prefs: ModelPrefs;
  planDefault: { id: string; label: string };
  versions: { id: string; selectable: boolean }[];
}

export function selectableFromState(state: StateLike): (id: string) => boolean {
  return (id) => state.versions.find((v) => v.id === id)?.selectable ?? id === state.planDefault.id;
}

/** The model the next build will request, and its price, exactly as the server will resolve it. */
export function previewGemini(
  state: StateLike,
  task: TaskInfo,
  modePrice: number,
): Resolved & { cost: number } {
  const r = resolveGemini(state.prefs, state.planDefault.id, task, selectableFromState(state));
  return { ...r, cost: versionCost(r.versionId, task.mode, modePrice) };
}

/** Short label for the header and chat box: "Gemini 3.5 Flash", "AI Otomatis", "Default paket · Gemini 4 Argon". */
export function activeLabel(state: StateLike | undefined): string {
  if (!state) return "…";
  const p = state.prefs;
  if (p.selection === "auto") return "AI Otomatis";
  if (p.selection === "manual" && p.version) return labelOfId(p.version);
  return `Default paket · ${state.planDefault.label}`;
}
