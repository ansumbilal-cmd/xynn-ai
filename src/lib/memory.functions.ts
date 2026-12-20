import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { ProjectMemory } from "./memory";

// Runs with the signed-in user's own Supabase client, so the table's RLS (auth.uid() = user_id) applies.
// No model call and no credits: /mem and /mem-clear are free.
type Res<T> = { data: T | null; error: { code?: string; message: string } | null };
interface Q<T> extends PromiseLike<Res<T>> {
  select(cols: string): Q<T>;
  eq(col: string, value: string): Q<T>;
  order(col: string, opts: { ascending: boolean }): Q<T>;
  limit(n: number): Q<T>;
}
interface Table {
  select(cols: string): Q<ProjectMemory[]>;
  delete(): Q<null>;
}
const table = (client: unknown) =>
  (client as { from(t: "project_memories"): Table }).from("project_memories");

const missing = (e: Res<unknown>["error"]) =>
  !!e && (e.code === "42P01" || e.code === "PGRST205" || /project_memories/.test(e.message));

const Project = z.object({ projectId: z.string().uuid() });

export const listMemories = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => Project.parse(d))
  .handler(async ({ context, data }): Promise<{ ready: boolean; memories: ProjectMemory[] }> => {
    const { data: rows, error } = await table(context.supabase)
      .select("id, kind, summary, created_at")
      .eq("project_id", data.projectId)
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(15);
    if (missing(error)) return { ready: false, memories: [] };
    if (error) throw new Error("Memori proyek gagal dimuat.");
    return { ready: true, memories: rows ?? [] };
  });

export const clearMemories = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => Project.parse(d))
  .handler(async ({ context, data }) => {
    const { error } = await table(context.supabase)
      .delete()
      .eq("project_id", data.projectId)
      .eq("user_id", context.userId);
    if (missing(error)) return { ok: true };
    if (error) throw new Error("Memori proyek gagal dihapus.");
    return { ok: true };
  });

export const deleteMemory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const { error } = await table(context.supabase)
      .delete()
      .eq("id", data.id)
      .eq("user_id", context.userId);
    if (error && !missing(error)) throw new Error("Memori gagal dihapus.");
    return { ok: true };
  });
