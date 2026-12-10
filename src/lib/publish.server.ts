import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { resolveAccess } from "./build.server";
import { buildPreviewDoc } from "./preview";

export type PublishResult = { ok: true; slug: string } | { ok: false; error: string };

export async function publish(userId: string, projectId: string, slug: string): Promise<PublishResult> {
  const { data: project } = await supabaseAdmin.from("projects").select("id, name").eq("id", projectId).eq("user_id", userId).maybeSingle();
  if (!project) return { ok: false, error: "Proyek tidak ditemukan." };
  const { data: files } = await supabaseAdmin.from("project_files").select("path, content").eq("project_id", projectId);
  const doc = buildPreviewDoc(files ?? []);
  if (!doc) return { ok: false, error: "Belum ada halaman yang bisa dipublikasikan. Jalankan build dulu." };
  const { error } = await supabaseAdmin
    .from("publications")
    .upsert({ project_id: projectId, user_id: userId, slug, title: project.name, doc, kind: "web", updated_at: new Date().toISOString() }, { onConflict: "project_id" });
  if (error) return { ok: false, error: error.code === "23505" ? "Alamat itu sudah dipakai. Pilih alamat lain." : "Gagal mempublikasikan." };
  return { ok: true, slug };
}

export async function unpublish(userId: string, projectId: string): Promise<void> {
  await supabaseAdmin.from("publications").delete().eq("project_id", projectId).eq("user_id", userId);
}

/** Public: anyone with the link may read a published page. The Free plan carries the XYNN AI banner. */
export async function readPublication(slug: string): Promise<{ title: string; doc: string; banner: boolean } | null> {
  const { data } = await supabaseAdmin.from("publications").select("title, doc, user_id").eq("slug", slug).maybeSingle();
  if (!data) return null;
  const access = await resolveAccess(data.user_id);
  return { title: data.title, doc: data.doc, banner: access.watermark };
}
