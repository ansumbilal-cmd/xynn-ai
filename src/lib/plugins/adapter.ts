/**
 * Universal Plugin Adapter.
 * Reads a plugin's files once (from GitHub, a ZIP, a SKILL.md or a Xynn manifest) and turns them into one
 * model-agnostic shape. Every model in model-registry.ts reads the same result through the plugin engine,
 * so a plugin is installed once and never per model.
 * Pure code: no network, no storage. plugins.server.ts does the fetching and saving.
 */

export type PluginSource = "github" | "zip" | "skill-md" | "mcp" | "xynn";

/** A file as the adapter sees it: text only for files it can read, size for every file. */
export interface PluginFile {
  path: string;
  size: number;
  text?: string | undefined;
}

/** Instructions any model can follow: works on every model, nothing to run. */
export interface PluginSkill {
  id: string;
  name: string;
  description: string;
  instructions: string;
  /** Small text references next to the skill (for example template.html), shown to the model with it. */
  references: { path: string; text: string }[];
  /** Scripts the skill tells its runner to execute; Xynn cannot run them. */
  localScripts: string[];
  enabled: boolean;
}

/** Code the plugin ships to be executed. Needs an isolated runner; never run in the browser. */
export interface PluginTool {
  id: string;
  name: string;
  path: string;
  runtime: "python" | "node" | "shell" | "binary" | "other";
}

/** A service outside Xynn the plugin talks to (MCP server, API needing a key). */
export interface PluginService {
  id: string;
  name: string;
  kind: "mcp-remote" | "mcp-local" | "api";
  url?: string | undefined;
  command?: string | undefined;
  /** Tool names a remote MCP server reported when Xynn asked it. */
  tools: { name: string; description: string }[];
  status: "reachable" | "unreachable" | "not-checked" | "needs-local-runner";
  note?: string | undefined;
}

export interface PluginDependency {
  name: string;
  version?: string | undefined;
  ecosystem: "npm" | "pip" | "system" | "env";
  /** Whether Xynn itself provides it (for example three.js and GSAP in the preview). */
  provided: boolean;
}

export type Compatibility = "full" | "partial" | "unsupported";

export interface InstalledPlugin {
  id: string;
  name: string;
  description: string;
  author: string;
  version: string;
  source: PluginSource;
  sourceUrl: string | null;
  /** Fingerprint of what was installed (GitHub ETag or commit), used by Update. */
  revision: string | null;
  installedAt: string;
  updatedAt: string;
  enabled: boolean;
  status: "installed" | "error";
  compatibility: Compatibility;
  compatibilityNote: string;
  skills: PluginSkill[];
  tools: PluginTool[];
  services: PluginService[];
  dependencies: PluginDependency[];
  configFiles: string[];
  warnings: string[];
}

export interface PluginMeta {
  source: PluginSource;
  sourceUrl?: string | null | undefined;
  revision?: string | null | undefined;
  fallbackName?: string | undefined;
  fallbackAuthor?: string | undefined;
  fallbackDescription?: string | undefined;
}

/** Libraries the Xynn preview already loads, so a skill needing them still works. */
const PROVIDED = new Set([
  "three",
  "gsap",
  "@fontsource/montserrat",
  "@fontsource/inter",
  "tailwindcss",
]);

const MAX_SKILL_CHARS = 40_000;
const MAX_REFERENCE_CHARS = 60_000;
const MAX_REFERENCES_PER_SKILL = 2;

export function slug(value: string): string {
  return (
    value
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "plugin"
  );
}

/** YAML frontmatter of a SKILL.md: flat `key: value` pairs, enough for name/description/version. */
export function parseFrontmatter(text: string): { data: Record<string, string>; body: string } {
  const m = text.match(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) return { data: {}, body: text };
  const data: Record<string, string> = {};
  let lastKey = "";
  for (const line of (m[1] ?? "").split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (kv) {
      lastKey = kv[1]!;
      data[lastKey] = unquote(kv[2] ?? "");
    } else if (lastKey && /^\s+\S/.test(line)) {
      data[lastKey] = `${data[lastKey] ? `${data[lastKey]} ` : ""}${line.trim()}`.trim();
    }
  }
  return { data, body: m[2] ?? "" };
}

function unquote(v: string): string {
  const t = v.trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'")))
    return t.slice(1, -1);
  return t;
}

/** The manifest fields the adapter reads (plugin.json, package.json, xynn-plugin.json, .mcp.json). */
interface Manifest {
  name?: unknown;
  displayName?: unknown;
  description?: unknown;
  version?: unknown;
  author?: unknown;
  instructions?: unknown;
  skills?: unknown;
  dependencies?: unknown;
  mcpServers?: unknown;
  servers?: unknown;
  url?: unknown;
  command?: unknown;
  args?: unknown;
}

function json(text: string | undefined): Manifest | null {
  if (!text) return null;
  try {
    const v: unknown = JSON.parse(text);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Manifest) : null;
  } catch {
    return null;
  }
}

function str(v: unknown): string {
  if (typeof v === "string") return v;
  if (
    v &&
    typeof v === "object" &&
    "name" in v &&
    typeof (v as { name: unknown }).name === "string"
  )
    return (v as { name: string }).name;
  return "";
}

function dirOf(path: string): string {
  const i = path.lastIndexOf("/");
  return i < 0 ? "" : path.slice(0, i);
}

function baseName(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

/** Strips the single top folder a GitHub/ZIP archive wraps everything in. */
export function stripArchiveRoot(files: PluginFile[]): PluginFile[] {
  const tops = new Set(files.map((f) => f.path.split("/")[0]));
  if (tops.size !== 1 || files.every((f) => !f.path.includes("/"))) return files;
  const top = [...tops][0]!;
  return files
    .filter((f) => f.path.length > top.length + 1)
    .map((f) => ({ ...f, path: f.path.slice(top.length + 1) }));
}

function runtimeOf(path: string): PluginTool["runtime"] | null {
  const name = baseName(path).toLowerCase();
  if (/\.py$/.test(name)) return "python";
  if (/\.(mjs|cjs|js|ts)$/.test(name) && !/\.(test|spec|config)\./.test(name)) return "node";
  if (/\.(sh|ps1|bat)$/.test(name)) return "shell";
  if (/\.(exe|bin|wasm)$/.test(name)) return "binary";
  return null;
}

const SCRIPT_REF =
  /(?:python3?|node|bash|sh|npx|bun)\s+["']?(?:\$[A-Z_]+\/)?([\w./-]+\.(?:py|js|mjs|sh|ts))/g;

function skillFrom(file: PluginFile, all: PluginFile[]): PluginSkill | null {
  const raw = file.text ?? "";
  if (!raw.trim()) return null;
  const { data, body } = parseFrontmatter(raw);
  const folder = dirOf(file.path);
  const name = data["name"] || (folder ? baseName(folder) : "") || "skill";
  const firstLine = body.split(/\r?\n/).find((l) => l.trim() && !l.startsWith("#")) ?? "";
  const description = (data["description"] || firstLine).slice(0, 600);
  const localScripts = new Set<string>();
  for (const m of body.matchAll(SCRIPT_REF)) localScripts.add(m[1]!);
  for (const f of all)
    if (dirOf(f.path) === folder && runtimeOf(f.path)) localScripts.add(baseName(f.path));
  const references = all
    .filter(
      (f) =>
        f !== file &&
        dirOf(f.path) === folder &&
        typeof f.text === "string" &&
        /\.(html|css|json|md|txt)$/i.test(f.path) &&
        f.text.length <= MAX_REFERENCE_CHARS,
    )
    .slice(0, MAX_REFERENCES_PER_SKILL)
    .map((f) => ({ path: baseName(f.path), text: f.text! }));
  return {
    id: slug(name),
    name,
    description,
    instructions: body.trim().slice(0, MAX_SKILL_CHARS),
    references,
    localScripts: [...localScripts].slice(0, 20),
    enabled: true,
  };
}

/** Reads every piece of a plugin and decides what each model can actually use. */
export function analyzePlugin(
  input: PluginFile[],
  meta: PluginMeta,
  now = new Date(),
): InstalledPlugin {
  const files = stripArchiveRoot(input).filter(
    (f) => !/(^|\/)(node_modules|\.git|vendor|dist)\//.test(f.path),
  );
  const byName = (re: RegExp) => files.filter((f) => re.test(f.path));
  const warnings: string[] = [];

  // Manifests, most specific first.
  const xynn = json(byName(/(^|\/)xynn-plugin\.json$/)[0]?.text);
  const claude = json(byName(/^\.claude-plugin\/plugin\.json$/)[0]?.text);
  const pkgFile = files.find((f) => f.path === "package.json") ?? byName(/(^|\/)package\.json$/)[0];
  const pkg = json(pkgFile?.text);
  const manifest: Manifest = xynn ?? claude ?? pkg ?? {};

  // Skills: SKILL.md files, plus skills declared inline in a Xynn manifest.
  const skills: PluginSkill[] = [];
  for (const f of byName(/(^|\/)SKILL\.md$/i)) {
    const s = skillFrom(f, files);
    if (s) skills.push(s);
  }
  if (xynn && Array.isArray(xynn.skills)) {
    for (const s of xynn.skills as Manifest[]) {
      const instructions = str(s.instructions);
      if (!instructions) continue;
      skills.push({
        id: slug(str(s.name) || "skill"),
        name: str(s.name) || "skill",
        description: str(s.description),
        instructions: instructions.slice(0, MAX_SKILL_CHARS),
        references: [],
        localScripts: [],
        enabled: true,
      });
    }
  }
  const seen = new Set<string>();
  for (const s of skills) {
    let id = s.id;
    for (let i = 2; seen.has(id); i++) id = `${s.id}-${i}`;
    s.id = id;
    seen.add(id);
  }

  // Executable code.
  const tools: PluginTool[] = files
    .map((f) => ({ f, rt: runtimeOf(f.path) }))
    .filter((x): x is { f: PluginFile; rt: PluginTool["runtime"] } => x.rt !== null)
    .slice(0, 50)
    .map(({ f, rt }) => ({ id: slug(f.path), name: baseName(f.path), path: f.path, runtime: rt }));

  // External services: MCP configs.
  const services: PluginService[] = [];
  for (const f of byName(/(^|\/)(\.mcp\.json|mcp\.json|mcp_servers\.json)$/)) {
    const cfg = json(f.text);
    const servers = (cfg?.mcpServers ?? cfg?.servers ?? {}) as Record<string, Manifest>;
    for (const [name, s] of Object.entries(servers)) {
      const url = str(s.url);
      services.push({
        id: slug(name),
        name,
        kind: url ? "mcp-remote" : "mcp-local",
        url: url || undefined,
        command: url
          ? undefined
          : [str(s.command), ...((s.args as string[]) ?? [])].join(" ").trim(),
        tools: [],
        status: url ? "not-checked" : "needs-local-runner",
        note: url
          ? undefined
          : "Server MCP ini dijalankan sebagai program lokal; Xynn tidak menjalankan program dari GitHub.",
      });
    }
  }

  // Dependencies.
  const dependencies: PluginDependency[] = [];
  const addNpm = (deps: unknown) => {
    if (!deps || typeof deps !== "object") return;
    for (const [name, version] of Object.entries(deps as Record<string, string>))
      dependencies.push({
        name,
        version: String(version),
        ecosystem: "npm",
        provided: PROVIDED.has(name),
      });
  };
  for (const f of byName(/(^|\/)package\.json$/)) addNpm(json(f.text)?.dependencies);
  for (const f of byName(/(^|\/)requirements\.txt$/)) {
    for (const line of (f.text ?? "").split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith("#")) continue;
      const [name, version] = t.split(/[=<>~!]=?/);
      dependencies.push({
        name: name!.trim(),
        version: version?.trim(),
        ecosystem: "pip",
        provided: false,
      });
    }
  }
  const allText = files.map((f) => f.text ?? "").join("\n");
  for (const sys of ["ffmpeg", "playwright", "blender", "chromium"]) {
    if (
      new RegExp(`\\b${sys}\\b`, "i").test(allText) &&
      !dependencies.some((d) => d.name.toLowerCase() === sys)
    )
      dependencies.push({ name: sys, ecosystem: "system", provided: false });
  }
  for (const m of allText.matchAll(/\b([A-Z][A-Z0-9]*_(?:API_KEY|TOKEN|SECRET))\b/g)) {
    if (!dependencies.some((d) => d.name === m[1]))
      dependencies.push({ name: m[1]!, ecosystem: "env", provided: false });
  }

  const configFiles = files
    .filter((f) =>
      /(^|\/)(xynn-plugin\.json|plugin\.json|marketplace\.json|package\.json|\.mcp\.json|mcp\.json|requirements\.txt|pyproject\.toml|config\.(json|ya?ml|toml))$/.test(
        f.path,
      ),
    )
    .map((f) => f.path)
    .slice(0, 30);

  // Compatibility: instructions run on every model; code and local services do not run in Xynn.
  const runsScripts = skills.some((s) => s.localScripts.length > 0);
  let compatibility: Compatibility;
  let compatibilityNote: string;
  if (skills.length === 0 && services.every((s) => s.kind !== "mcp-remote")) {
    compatibility = "unsupported";
    compatibilityNote =
      tools.length > 0
        ? "Plugin ini hanya berisi kode yang harus dijalankan. Xynn belum punya runner terisolasi untuk kode dari GitHub, jadi plugin ini belum bisa dipakai."
        : "Tidak ditemukan SKILL.md, manifest skill, atau server MCP yang bisa dibaca.";
  } else if (runsScripts || tools.length > 0 || services.some((s) => s.kind === "mcp-local")) {
    compatibility = "partial";
    compatibilityNote =
      "Instruksi skill bisa dipakai semua model. Skrip bawaannya (mis. build.py) tidak dijalankan: model menulis ulang hasilnya langsung sebagai kode proyek Xynn.";
  } else {
    compatibility = "full";
    compatibilityNote = "Semua isi plugin berupa instruksi, jadi bisa dipakai semua model.";
  }
  const missing = dependencies.filter((d) => !d.provided && d.ecosystem !== "npm");
  if (missing.length)
    warnings.push(
      `Butuh di luar Xynn: ${missing
        .map((d) => d.name)
        .slice(0, 8)
        .join(", ")}. Bagian yang memakainya tidak berjalan.`,
    );
  if (skills.some((s) => s.instructions.length >= MAX_SKILL_CHARS))
    warnings.push("Ada SKILL.md yang sangat panjang; hanya 40.000 karakter pertama yang dipakai.");

  const name =
    str(manifest.displayName) ||
    str(manifest.name) ||
    skills[0]?.name ||
    meta.fallbackName ||
    "Plugin tanpa nama";
  const iso = now.toISOString();
  return {
    id: slug(name),
    name,
    description: (
      str(manifest.description) ||
      meta.fallbackDescription ||
      skills[0]?.description ||
      ""
    ).slice(0, 600),
    author: str(manifest.author) || meta.fallbackAuthor || "Tidak diketahui",
    version: str(manifest.version) || "0.0.0",
    source: meta.source,
    sourceUrl: meta.sourceUrl ?? null,
    revision: meta.revision ?? null,
    installedAt: iso,
    updatedAt: iso,
    enabled: true,
    status: "installed",
    compatibility,
    compatibilityNote,
    skills,
    tools,
    services,
    dependencies: dependencies.slice(0, 60),
    configFiles,
    warnings,
  };
}

/** Which text files the importer keeps; everything else is listed by size only. */
export function isReadable(path: string, size: number): boolean {
  if (size > 200_000) return false;
  return /(SKILL\.md|\.(md|json|txt|toml|ya?ml|html|css|py|js|mjs|cjs|ts|sh|ps1))$/i.test(path);
}

/** Parses "owner/repo", a repo URL, or a /tree/<ref>/<path> URL. */
export function parseGithubUrl(
  input: string,
): { owner: string; repo: string; ref: string | null; path: string } | null {
  const t = input
    .trim()
    .replace(/\.git$/, "")
    .replace(/\/+$/, "");
  const short = t.match(/^([\w.-]+)\/([\w.-]+)$/);
  if (short) return { owner: short[1]!, repo: short[2]!, ref: null, path: "" };
  const m = t.match(
    /^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+)(?:\/(?:tree|blob)\/([^/]+)(?:\/(.*))?)?$/,
  );
  if (!m) return null;
  return {
    owner: m[1]!,
    repo: m[2]!,
    ref: m[3] ?? null,
    path: (m[4] ?? "").replace(/\/SKILL\.md$/i, ""),
  };
}
