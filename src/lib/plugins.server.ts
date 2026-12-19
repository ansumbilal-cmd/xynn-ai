// Plugin Hub storage and importers. Server only: fetches GitHub, probes MCP servers, saves per user.
// Plugins are read as files and analysed; no code from a plugin is ever executed, here or in the browser.
import { unzipSync, strFromU8 } from "fflate";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  analyzePlugin,
  isReadable,
  parseGithubUrl,
  slug,
  type InstalledPlugin,
  type PluginFile,
  type PluginService,
} from "./plugins/adapter";
import { pluginSection } from "./plugins/engine";

// One private row per user in app_settings (service role only, no client policy), until the
// schema gets its own plugins table through Lovable.
const keyFor = (userId: string) => `user_plugins:${userId}`;
const MAX_ZIP_BYTES = 30 * 1024 * 1024;
const MAX_STORE_CHARS = 1_800_000;
const MAX_PLUGINS = 40;

export class PluginError extends Error {}

export async function loadPlugins(userId: string): Promise<InstalledPlugin[]> {
  const { data, error } = await supabaseAdmin
    .from("app_settings")
    .select("value")
    .eq("key", keyFor(userId))
    .maybeSingle();
  if (error) throw new PluginError("Daftar plugin tidak bisa dibaca dari server.");
  const value = data?.value as unknown;
  return Array.isArray(value) ? (value as InstalledPlugin[]) : [];
}

async function savePlugins(userId: string, plugins: InstalledPlugin[]): Promise<void> {
  const size = JSON.stringify(plugins).length;
  if (size > MAX_STORE_CHARS)
    throw new PluginError(
      "Penyimpanan plugin penuh (maks. ±1,8 MB teks). Hapus plugin yang tidak dipakai dulu.",
    );
  const { error } = await supabaseAdmin
    .from("app_settings")
    .upsert({ key: keyFor(userId), value: plugins as never, updated_at: new Date().toISOString() });
  if (error) throw new PluginError("Plugin gagal disimpan di server.");
}

async function addPlugin(userId: string, plugin: InstalledPlugin): Promise<InstalledPlugin> {
  const list = await loadPlugins(userId);
  const existing = list.findIndex(
    (p) => p.id === plugin.id || (plugin.sourceUrl && p.sourceUrl === plugin.sourceUrl),
  );
  if (existing >= 0) {
    // Reinstalling keeps the user's on/off choices.
    const old = list[existing]!;
    plugin.id = old.id;
    plugin.installedAt = old.installedAt;
    plugin.enabled = old.enabled;
    for (const s of plugin.skills)
      s.enabled = old.skills.find((o) => o.id === s.id)?.enabled ?? true;
    list[existing] = plugin;
  } else {
    if (list.length >= MAX_PLUGINS)
      throw new PluginError(`Maksimal ${MAX_PLUGINS} plugin terpasang.`);
    let id = plugin.id;
    for (let i = 2; list.some((p) => p.id === id); i++) id = `${plugin.id}-${i}`;
    plugin.id = id;
    list.push(plugin);
  }
  await savePlugins(userId, list);
  return plugin;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  ms = 15_000,
): Promise<Response> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}

/** Files of a GitHub repo, read from its ZIP download (no API quota needed). */
async function githubFiles(url: string) {
  const parsed = parseGithubUrl(url);
  if (!parsed) throw new PluginError("Link GitHub tidak dikenali. Contoh: github.com/pemilik/repo");
  const { owner, repo, ref, path } = parsed;
  const res = await fetchWithTimeout(
    `https://codeload.github.com/${owner}/${repo}/zip/${encodeURIComponent(ref ?? "HEAD")}`,
    {},
    25_000,
  ).catch(() => null);
  if (!res) throw new PluginError("GitHub tidak merespons. Coba lagi sebentar lagi.");
  if (res.status === 404)
    throw new PluginError(
      "Repo tidak ditemukan, atau repo-nya private. Xynn hanya bisa memasang repo publik.",
    );
  if (!res.ok) throw new PluginError(`GitHub menolak unduhan (status ${res.status}).`);
  const length = Number(res.headers.get("content-length") ?? 0);
  if (length > MAX_ZIP_BYTES)
    throw new PluginError("Repo terlalu besar untuk dipasang (maks. 30 MB).");
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf.byteLength > MAX_ZIP_BYTES)
    throw new PluginError("Repo terlalu besar untuk dipasang (maks. 30 MB).");

  const files = unzipArchive(buf);
  const scoped = path
    ? files.filter((f) => f.path.split("/").slice(1).join("/").startsWith(`${path}/`))
    : files;
  if (path && scoped.length === 0) throw new PluginError(`Folder "${path}" tidak ada di repo itu.`);

  // Repo description and owner are nice to have; the API quota may be empty, so never fail on it.
  let description = "";
  let commit: string | null = null;
  const meta = await fetchWithTimeout(
    `https://api.github.com/repos/${owner}/${repo}`,
    {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "xynn-ai-plugin-hub" },
    },
    5_000,
  ).catch(() => null);
  if (meta?.ok) {
    const j = (await meta.json().catch(() => ({}))) as { description?: string; pushed_at?: string };
    description = j.description ?? "";
    commit = j.pushed_at ?? null;
  }
  return {
    files: scoped,
    owner,
    repo,
    description,
    revision: res.headers.get("etag") ?? commit,
    sourceUrl: `https://github.com/${owner}/${repo}${ref ? `/tree/${ref}${path ? `/${path}` : ""}` : ""}`,
    name: path ? path.split("/").pop()! : repo,
  };
}

export function unzipArchive(buf: Uint8Array): PluginFile[] {
  const sizes: PluginFile[] = [];
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(buf, {
      filter: (f) => {
        if (f.name.endsWith("/")) return false;
        sizes.push({ path: f.name, size: f.originalSize });
        return isReadable(f.name, f.originalSize);
      },
    });
  } catch {
    throw new PluginError("File ZIP rusak atau bukan ZIP.");
  }
  return sizes.map((f) => {
    const data = entries[f.path];
    if (!data) return f;
    try {
      return { ...f, text: strFromU8(data) };
    } catch {
      return f;
    }
  });
}

export async function installFromGithub(userId: string, url: string) {
  const g = await githubFiles(url);
  const plugin = analyzePlugin(g.files, {
    source: "github",
    sourceUrl: g.sourceUrl,
    revision: g.revision,
    fallbackName: g.name,
    fallbackAuthor: g.owner,
    fallbackDescription: g.description,
  });
  if (!plugin.description && g.description) plugin.description = g.description;
  return addPlugin(userId, plugin);
}

export async function installFromFiles(userId: string, name: string, files: PluginFile[]) {
  if (files.length === 0) throw new PluginError("ZIP kosong.");
  return addPlugin(
    userId,
    analyzePlugin(files, { source: "zip", fallbackName: name.replace(/\.zip$/i, "") }),
  );
}

export async function installSkillMd(userId: string, name: string, text: string) {
  if (!text.trim()) throw new PluginError("Isi SKILL.md kosong.");
  const plugin = analyzePlugin([{ path: "SKILL.md", size: text.length, text }], {
    source: "skill-md",
    fallbackName: name || "Skill",
  });
  if (plugin.skills.length === 0)
    throw new PluginError("SKILL.md tidak berisi instruksi yang bisa dibaca.");
  return addPlugin(userId, plugin);
}

export async function installXynnManifest(userId: string, text: string) {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new PluginError("xynn-plugin.json bukan JSON yang valid.");
  }
  if (!parsed || typeof parsed !== "object" || !("name" in parsed))
    throw new PluginError('xynn-plugin.json wajib punya "name" dan "skills".');
  const plugin = analyzePlugin([{ path: "xynn-plugin.json", size: text.length, text }], {
    source: "xynn",
  });
  if (plugin.skills.length === 0)
    throw new PluginError('xynn-plugin.json belum punya "skills" berisi "instructions".');
  return addPlugin(userId, plugin);
}

function assertPublicHttps(raw: string): URL {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new PluginError("URL server MCP tidak valid.");
  }
  if (u.protocol !== "https:") throw new PluginError("Server MCP harus memakai https://.");
  const h = u.hostname.toLowerCase();
  if (
    h === "localhost" ||
    h.endsWith(".local") ||
    h.endsWith(".internal") ||
    /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.)/.test(h) ||
    h.startsWith("[")
  )
    throw new PluginError("Server MCP harus berada di internet publik.");
  return u;
}

async function rpc(url: string, body: unknown, session: string | null) {
  const res = await fetchWithTimeout(
    url,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        ...(session ? { "Mcp-Session-Id": session } : {}),
      },
      body: JSON.stringify(body),
    },
    10_000,
  );
  const text = await res.text();
  let payload: unknown = null;
  const dataLines = text.split(/\r?\n/).filter((l) => l.startsWith("data:"));
  try {
    payload = dataLines.length
      ? JSON.parse(dataLines[dataLines.length - 1]!.slice(5))
      : JSON.parse(text);
  } catch {
    payload = null;
  }
  return {
    res,
    payload: payload as {
      result?: {
        tools?: { name: string; description?: string }[];
        serverInfo?: { name?: string; version?: string };
      };
      error?: { message?: string };
    } | null,
  };
}

/** Asks a remote MCP server (Streamable HTTP) which tools it has. Only reads; calls no tool. */
export async function probeMcp(
  raw: string,
): Promise<
  Pick<PluginService, "status" | "tools" | "note"> & {
    serverName?: string | undefined;
    version?: string | undefined;
  }
> {
  const url = assertPublicHttps(raw).toString();
  try {
    const init = await rpc(
      url,
      {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-03-26",
          capabilities: {},
          clientInfo: { name: "xynn-ai", version: "1.0.0" },
        },
      },
      null,
    );
    if (init.res.status === 401 || init.res.status === 403)
      return {
        status: "unreachable",
        tools: [],
        note: "Server ini butuh login/token. Server MCP dengan login belum didukung Plugin Hub.",
      };
    if (!init.res.ok || !init.payload?.result)
      return {
        status: "unreachable",
        tools: [],
        note: `Server tidak menjawab sebagai MCP (status ${init.res.status}).`,
      };
    const session = init.res.headers.get("mcp-session-id");
    await rpc(url, { jsonrpc: "2.0", method: "notifications/initialized" }, session).catch(
      () => null,
    );
    const list = await rpc(
      url,
      { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} },
      session,
    );
    const tools = (list.payload?.result?.tools ?? []).slice(0, 60).map((t) => ({
      name: String(t.name),
      description: String(t.description ?? "").slice(0, 300),
    }));
    return {
      status: "reachable",
      tools,
      serverName: init.payload.result.serverInfo?.name,
      version: init.payload.result.serverInfo?.version,
    };
  } catch {
    return {
      status: "unreachable",
      tools: [],
      note: "Server MCP tidak bisa dihubungi dalam 10 detik.",
    };
  }
}

export async function installMcp(userId: string, name: string, url: string) {
  const probe = await probeMcp(url);
  const now = new Date().toISOString();
  const title = name.trim() || probe.serverName || new URL(url).hostname;
  const plugin: InstalledPlugin = {
    id: slug(title),
    name: title,
    description: probe.tools.length
      ? `Server MCP dengan ${probe.tools.length} tool.`
      : "Server MCP eksternal.",
    author: new URL(url).hostname,
    version: probe.version ?? "—",
    source: "mcp",
    sourceUrl: url,
    revision: null,
    installedAt: now,
    updatedAt: now,
    enabled: true,
    status: probe.status === "reachable" ? "installed" : "error",
    compatibility: probe.status === "reachable" ? "partial" : "unsupported",
    compatibilityNote:
      probe.status === "reachable"
        ? "Daftar tool terbaca dan ditampilkan ke semua model. Model belum bisa memanggil tool MCP secara langsung saat build; itu tahap berikutnya."
        : (probe.note ?? "Server MCP tidak bisa dihubungi."),
    skills: [],
    tools: [],
    services: [{ id: slug(title), name: title, kind: "mcp-remote", url, ...probe }],
    dependencies: [],
    configFiles: [],
    warnings: probe.note ? [probe.note] : [],
  };
  return addPlugin(userId, plugin);
}

export async function setPluginEnabled(
  userId: string,
  pluginId: string,
  enabled: boolean,
  skillId?: string,
) {
  const list = await loadPlugins(userId);
  const p = list.find((x) => x.id === pluginId);
  if (!p) throw new PluginError("Plugin tidak ditemukan.");
  if (skillId) {
    const s = p.skills.find((x) => x.id === skillId);
    if (!s) throw new PluginError("Skill tidak ditemukan.");
    s.enabled = enabled;
  } else p.enabled = enabled;
  await savePlugins(userId, list);
  return p;
}

export async function uninstallPlugin(userId: string, pluginId: string) {
  const list = await loadPlugins(userId);
  const next = list.filter((p) => p.id !== pluginId);
  if (next.length === list.length) throw new PluginError("Plugin tidak ditemukan.");
  await savePlugins(userId, next);
}

/** Re-reads a GitHub or MCP plugin from its source. Says so plainly when nothing changed. */
export async function updatePlugin(
  userId: string,
  pluginId: string,
): Promise<{ plugin: InstalledPlugin; changed: boolean }> {
  const list = await loadPlugins(userId);
  const p = list.find((x) => x.id === pluginId);
  if (!p) throw new PluginError("Plugin tidak ditemukan.");
  if (p.source === "mcp" && p.sourceUrl)
    return { plugin: await installMcp(userId, p.name, p.sourceUrl), changed: true };
  if (p.source !== "github" || !p.sourceUrl)
    throw new PluginError(
      "Plugin dari ZIP atau SKILL.md diperbarui dengan memasang file versi barunya.",
    );
  const before = p.revision;
  const plugin = await installFromGithub(userId, p.sourceUrl);
  return { plugin, changed: !before || before !== plugin.revision };
}

/** The shared section added to every model's prompt. Never fails a build: an error means no plugins. */
export async function pluginPromptFor(
  userId: string,
  request: string,
): Promise<{ section: string; used: string[] }> {
  try {
    const plugins = await loadPlugins(userId);
    const section = pluginSection(plugins, request);
    const used = [...section.matchAll(/=== PLUGIN SKILL: (.+?) \(from/g)].map((m) => m[1]!);
    return { section, used };
  } catch (e) {
    console.error("[plugins] load failed", e);
    return { section: "", used: [] };
  }
}
