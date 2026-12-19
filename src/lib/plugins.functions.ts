import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function guard<T>(fn: () => Promise<T>): Promise<T> {
  const { PluginError } = await import("./plugins.server");
  try {
    return await fn();
  } catch (e) {
    if (e instanceof PluginError) throw new Error(e.message);
    console.error("[plugins]", e);
    throw new Error("Plugin Hub gagal memproses permintaan ini.");
  }
}

export const listPlugins = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) =>
    guard(async () => (await import("./plugins.server")).loadPlugins(context.userId)),
  );

const Install = z.discriminatedUnion("method", [
  z.object({ method: z.literal("github"), url: z.string().trim().min(3).max(500) }),
  z.object({
    method: z.literal("skill-md"),
    name: z.string().max(80).default(""),
    text: z.string().min(1).max(200_000),
  }),
  z.object({ method: z.literal("xynn"), text: z.string().min(1).max(200_000) }),
  z.object({
    method: z.literal("mcp"),
    name: z.string().max(80).default(""),
    url: z.string().trim().url().max(500),
  }),
  z.object({
    method: z.literal("zip"),
    name: z.string().max(120),
    files: z
      .array(
        z.object({
          path: z.string().max(300),
          size: z.number().int().min(0),
          text: z.string().max(200_000).optional(),
        }),
      )
      .max(3000),
  }),
]);

export const installPlugin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => {
    const parsed = Install.parse(d);
    if (parsed.method === "zip") {
      const total = parsed.files.reduce((n, f) => n + (f.text?.length ?? 0), 0);
      if (total > 4_000_000) throw new Error("Isi teks ZIP terlalu besar (maks. 4 MB teks).");
    }
    return parsed;
  })
  .handler(async ({ context, data }) =>
    guard(async () => {
      const s = await import("./plugins.server");
      switch (data.method) {
        case "github":
          return s.installFromGithub(context.userId, data.url);
        case "skill-md":
          return s.installSkillMd(context.userId, data.name, data.text);
        case "xynn":
          return s.installXynnManifest(context.userId, data.text);
        case "mcp":
          return s.installMcp(context.userId, data.name, data.url);
        case "zip":
          return s.installFromFiles(context.userId, data.name, data.files);
      }
    }),
  );

export const togglePlugin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        pluginId: z.string().min(1).max(80),
        skillId: z.string().max(80).optional(),
        enabled: z.boolean(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) =>
    guard(async () =>
      (await import("./plugins.server")).setPluginEnabled(
        context.userId,
        data.pluginId,
        data.enabled,
        data.skillId,
      ),
    ),
  );

export const updatePluginFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ pluginId: z.string().min(1).max(80) }).parse(d))
  .handler(async ({ context, data }) =>
    guard(async () =>
      (await import("./plugins.server")).updatePlugin(context.userId, data.pluginId),
    ),
  );

export const uninstallPluginFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ pluginId: z.string().min(1).max(80) }).parse(d))
  .handler(async ({ context, data }) =>
    guard(async () => {
      await (await import("./plugins.server")).uninstallPlugin(context.userId, data.pluginId);
      return { ok: true };
    }),
  );
