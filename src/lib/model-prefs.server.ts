// The user's Gemini model choice, saved on the server (server only).
// Stored in the Supabase auth user's app_metadata under "xynn_model": app_metadata can only be written with the
// service role, so the browser cannot set a model the server would not allow. Needs no database migration.
// The AI Model page, the chat box and the build server all read and write it through this file: one source of truth.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { defaultMode, getMode, getModel } from "./catalog";
import {
  GEMINI_VERSIONS,
  availabilityOf,
  getVersion,
  labelOfId,
  parseModelCommand,
  resolveSwitch,
  sanitizePrefs,
  type AvailabilityContext,
  type ModelCommand,
  type ModelPrefs,
  type Selection,
} from "./gemini-versions";
import { gatewayCatalog } from "./model-registry";

const KEY = "xynn_model";

export async function readModelPrefs(userId: string): Promise<ModelPrefs> {
  const { data, error } = await supabaseAdmin.auth.admin.getUserById(userId);
  if (error) console.error("[model-prefs] read failed", error.message);
  return sanitizePrefs((data?.user?.app_metadata as Record<string, unknown> | undefined)?.[KEY]);
}

export async function writeModelPrefs(userId: string, prefs: ModelPrefs): Promise<ModelPrefs> {
  const { data } = await supabaseAdmin.auth.admin.getUserById(userId);
  const meta = (data?.user?.app_metadata ?? {}) as Record<string, unknown>;
  const next = { ...prefs, updatedAt: new Date().toISOString() };
  const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, {
    app_metadata: { ...meta, [KEY]: next },
  });
  if (error) throw new Error(`Pilihan model gagal disimpan: ${error.message}`);
  return next;
}

export async function availabilityContext(): Promise<AvailabilityContext> {
  return { gatewayIds: await gatewayCatalog(), hasDirectKey: !!process.env["GEMINI_API_KEY"] };
}

export function selectableFn(ctx: AvailabilityContext): (id: string) => boolean {
  return (id) => {
    const v = getVersion(id);
    // Plan models outside the picker (Argon, Carbon) are judged by the gateway listing alone.
    if (!v) return ctx.gatewayIds === null || ctx.gatewayIds.has(id);
    return availabilityOf(v, ctx).selectable;
  };
}

/** Everything the AI Model page and the chat box show. */
export async function modelState(userId: string, planSlug: string) {
  const [prefs, ctx] = await Promise.all([readModelPrefs(userId), availabilityContext()]);
  return {
    prefs,
    planDefault: { id: planSlug, label: labelOfId(planSlug) },
    hasDirectKey: ctx.hasDirectKey,
    gatewayListed: ctx.gatewayIds !== null,
    versions: GEMINI_VERSIONS.map((v) => {
      const a = availabilityOf(v, ctx);
      return {
        id: v.id,
        label: v.label,
        requestedAs: v.requestedAs ?? null,
        provider: v.provider,
        gatewayId: v.gatewayId,
        directId: v.directId,
        catalogStatus: v.catalogStatus,
        note: v.note,
        googleFreeTier: v.googleFreeTier,
        freeTierSource: v.freeTierSource ?? null,
        credits: v.credits,
        creditBasis: v.creditBasis,
        status: a.status,
        selectable: a.selectable,
        reason: a.reason,
        route: a.route,
      };
    }),
  };
}
export type ModelState = Awaited<ReturnType<typeof modelState>>;

function describe(prefs: ModelPrefs, planSlug: string): string {
  if (prefs.selection === "auto") return "AI Otomatis";
  if (prefs.selection === "manual" && prefs.version) return labelOfId(prefs.version);
  return `default paket (${labelOfId(planSlug)})`;
}

export interface CommandResult {
  ok: boolean;
  message: string;
  prefs: ModelPrefs;
  /** Project row changes (provider and build mode), when the command switched provider. */
  project?: { model: string; build_mode: string };
}

export interface CommandContext {
  userId: string;
  planSlug: string;
  allowedModels: string[];
  project: { model: string; build_mode: string } | null;
  /** A build is running right now: say the change applies to the next one. */
  running: boolean;
}

const NEXT = "Model ini akan digunakan untuk Build berikutnya.";

/** Apply one model command (from chat or from the AI Model page) and save it. Never switches silently. */
export async function applyModelCommand(
  cmd: ModelCommand | { type: "select"; versionId: string },
  c: CommandContext,
): Promise<CommandResult> {
  const [prefs, ctx] = await Promise.all([readModelPrefs(c.userId), availabilityContext()]);
  const can = selectableFn(ctx);
  const snapshot = { selection: prefs.selection, version: prefs.version };
  const runningNote = c.running
    ? " Build yang sedang berjalan tetap memakai model sebelumnya sampai selesai."
    : "";
  const alternatives = () =>
    GEMINI_VERSIONS.filter((v) => can(v.id))
      .map((v) => v.label)
      .join(", ");
  const lockedMsg = () =>
    `Model sedang dikunci di ${describe(prefs, c.planSlug)}, jadi tidak saya ganti. Ketik "Buka kunci model" dulu kalau mau mengganti.`;
  const save = async (next: ModelPrefs) => writeModelPrefs(c.userId, next);
  /** Switching to a Gemini version also makes Gemini the project's provider. */
  const geminiProject = () => {
    if (!c.project || c.project.model === "gemini") return undefined;
    const mode = getMode("gemini", c.project.build_mode)
      ? c.project.build_mode
      : defaultMode("gemini");
    return { model: "gemini", build_mode: mode };
  };

  const selectVersion = async (versionId: string): Promise<CommandResult> => {
    const v = getVersion(versionId);
    if (!v)
      return {
        ok: false,
        message: `Model ${versionId} tidak terdaftar. Yang tersedia: ${alternatives()}.`,
        prefs,
      };
    if (prefs.locked && !(prefs.selection === "manual" && prefs.version === v.id))
      return { ok: false, message: lockedMsg(), prefs };
    const a = availabilityOf(v, ctx);
    if (!a.selectable)
      return {
        ok: false,
        message: `${v.label} tidak bisa dipakai: ${a.reason} Model aktif tidak diubah (${describe(prefs, c.planSlug)}). Pilihan yang tersedia: ${alternatives()}.`,
        prefs,
      };
    const next = await save({ ...prefs, selection: "manual", version: v.id, previous: snapshot });
    const warn =
      a.status === "deprecated"
        ? ` Catatan: ${v.note}`
        : a.status === "key_only"
          ? ` Catatan: ${a.reason}`
          : "";
    const project = geminiProject();
    return {
      ok: true,
      message: `Model berhasil diganti ke ${v.label}. ${NEXT}${project ? " Provider proyek ini juga diganti ke Google Gemini." : ""}${warn}${runningNote}`,
      prefs: next,
      ...(project ? { project } : {}),
    };
  };

  switch (cmd.type) {
    case "select":
      return selectVersion(cmd.versionId);
    case "switch": {
      const target = resolveSwitch(cmd.query);
      if (target.kind === "gemini") return selectVersion(target.version.id);
      if (target.kind === "provider") {
        if (prefs.locked) return { ok: false, message: lockedMsg(), prefs };
        const def = getModel(target.modelId);
        if (!def) return { ok: false, message: "Model itu tidak terdaftar.", prefs };
        if (!c.allowedModels.includes(def.id))
          return {
            ok: false,
            message: `${def.name} hanya tersedia mulai paket ${def.plan}. Model aktif tidak diubah.`,
            prefs,
          };
        if (!c.project)
          return { ok: false, message: "Buka proyek dulu untuk mengganti provider.", prefs };
        const mode = getMode(def.id, c.project.build_mode)
          ? c.project.build_mode
          : defaultMode(def.id);
        return {
          ok: true,
          message: `Provider proyek ini diganti ke ${def.name}. ${NEXT}${def.id === "gemini" ? ` Versi Gemini: ${describe(prefs, c.planSlug)}.` : ""}${runningNote}`,
          prefs,
          project: { model: def.id, build_mode: mode },
        };
      }
      return {
        ok: false,
        message: `Saya tidak menemukan model "${target.query}" di katalog XYNN AI, jadi model tidak diganti. Pilihan yang tersedia: ${alternatives()}.`,
        prefs,
      };
    }
    case "previous": {
      if (prefs.locked) return { ok: false, message: lockedMsg(), prefs };
      const p = prefs.previous;
      if (!p)
        return {
          ok: false,
          message: `Belum ada model sebelumnya yang tersimpan. Model aktif: ${describe(prefs, c.planSlug)}.`,
          prefs,
        };
      if (p.selection === "manual" && p.version && !can(p.version))
        return {
          ok: false,
          message: `Model sebelumnya (${labelOfId(p.version)}) sedang tidak tersedia, jadi tidak saya pakai. Pilihan yang tersedia: ${alternatives()}.`,
          prefs,
        };
      const next = await save({
        ...prefs,
        selection: p.selection,
        version: p.version,
        previous: snapshot,
      });
      const project = p.selection === "manual" ? geminiProject() : undefined;
      return {
        ok: true,
        message: `Kembali ke ${describe(next, c.planSlug)}. ${NEXT}${runningNote}`,
        prefs: next,
        ...(project ? { project } : {}),
      };
    }
    case "default": {
      if (prefs.locked) return { ok: false, message: lockedMsg(), prefs };
      const next = await save({ ...prefs, selection: "default", previous: snapshot });
      return {
        ok: true,
        message: `Model dikembalikan ke default paket: ${labelOfId(c.planSlug)}. ${NEXT}${runningNote}`,
        prefs: next,
      };
    }
    case "auto": {
      if (prefs.locked) return { ok: false, message: lockedMsg(), prefs };
      const next = await save({ ...prefs, selection: "auto" as Selection, previous: snapshot });
      const project = geminiProject();
      return {
        ok: true,
        message: `AI Otomatis aktif. Setiap Build memilih model yang tersedia sesuai tugas: Gemini 3.1 Flash-Lite untuk tugas ringan, Gemini 3.8 Flash untuk tugas menengah, Gemini 4 Hydrogen untuk 3D, animasi dan proyek banyak file. Biaya mengikuti model yang dipilih dan ditampilkan sebelum Build.${runningNote}`,
        prefs: next,
        ...(project ? { project } : {}),
      };
    }
    case "lock": {
      if (prefs.selection === "auto")
        return {
          ok: false,
          message:
            'AI Otomatis tidak bisa dikunci karena modelnya berubah per tugas. Pilih satu model dulu, misalnya "Ganti ke Gemini 3.8 Flash", lalu "Kunci model ini".',
          prefs,
        };
      if (prefs.locked)
        return {
          ok: true,
          message: `Model sudah terkunci di ${describe(prefs, c.planSlug)}.`,
          prefs,
        };
      const next = await save({ ...prefs, locked: true });
      return {
        ok: true,
        message: `Model dikunci di ${describe(next, c.planSlug)}. Model tidak akan diganti otomatis atau lewat chat, dan tidak pindah ke model cadangan kalau sedang sibuk. Ketik "Buka kunci model" untuk membuka.`,
        prefs: next,
      };
    }
    case "unlock": {
      if (!prefs.locked)
        return {
          ok: true,
          message: `Model tidak sedang dikunci. Model aktif: ${describe(prefs, c.planSlug)}.`,
          prefs,
        };
      const next = await save({ ...prefs, locked: false });
      return {
        ok: true,
        message: `Kunci model dibuka. Model aktif tetap ${describe(next, c.planSlug)}; sekarang bisa diganti lagi.`,
        prefs: next,
      };
    }
    case "status":
      return {
        ok: true,
        message: `Model aktif: ${describe(prefs, c.planSlug)}${prefs.locked ? " (dikunci)" : ""}.`,
        prefs,
      };
  }
}

export { parseModelCommand };
