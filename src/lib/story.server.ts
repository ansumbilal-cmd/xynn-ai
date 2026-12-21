// 3D Story Studio, server side: storyboard and character writing through the SAME model layer as builds
// (callModel + Gemini router + shared plugin engine). No model is hardcoded here: the user's plan and the
// AI Models page decide, exactly like a build.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { getModel, MODELS, type ModelId } from "./catalog";
import { callModel, chatCost, lunexaRoute, modelAllowed, resolveAccess } from "./build.server";
import { resolveGemini } from "./gemini-versions";
import { newRoute, summarizeRoute } from "./model-registry";
import { availabilityContext, readModelPrefs, selectableFn } from "./model-prefs.server";
import { pluginPromptFor } from "./plugins.server";
import {
  extractJson,
  normalizeCharacter,
  normalizeScene,
  parseStoryboard,
  sceneSystem,
  storyboardSystem,
  type DraftCharacter,
  type Storyboard,
} from "./story/storyboard";
import { AGES, BUILDS, HAIRSTYLES, HEADWEAR, OUTFITS, type Scene } from "./story/types";

export class StoryError extends Error {}

export async function storyModels(userId: string) {
  const access = await resolveAccess(userId);
  return {
    plan: access.planName,
    gemini: access.geminiLabel,
    cost: await chatCost(),
    models: MODELS.map((m) => ({
      id: m.id,
      name: m.id === "gemini" ? `${m.name} (${access.geminiLabel} / pilihan di AI Model)` : m.name,
      allowed: modelAllowed(access.models, m.id),
      plan: m.plan,
    })),
  };
}

interface RunResult {
  text: string;
  model: string;
  plugins: string[];
  balance: number;
}

/** Charge once (chat price), call the chosen model, refund if the call fails. */
async function run(
  userId: string,
  modelId: ModelId,
  label: string,
  request: string,
  system: (pluginSection: string) => string,
  user: string,
  images: string[] = [],
): Promise<RunResult> {
  const model = getModel(modelId);
  if (!model) throw new StoryError("Model tidak dikenal.");
  const access = await resolveAccess(userId);
  if (!modelAllowed(access.models, model.id))
    throw new StoryError(
      `${model.name} hanya tersedia mulai paket ${model.plan}. Paket Anda: ${access.planName}.`,
    );

  let slug = model.slug;
  let allowFallback = true;
  if (model.id === "gemini") {
    const [prefs, ctx] = await Promise.all([readModelPrefs(userId), availabilityContext()]);
    const chosen = resolveGemini(
      prefs,
      access.geminiSlug,
      {
        prompt: request,
        toolId: "story-3d",
        fileCount: 0,
        mode: "standard",
        kind: "chat",
        escalate: false,
      },
      selectableFn(ctx),
    );
    if (chosen.blocked) throw new StoryError(chosen.blocked);
    slug = chosen.versionId;
    allowFallback = chosen.allowFallback;
  }

  const cost = await chatCost();
  const charge = await supabaseAdmin.rpc("apply_credit_delta", {
    _user_id: userId,
    _amount: -cost,
    _kind: "chat",
    _description: `3D Story Studio · ${label} · ${model.name}`,
    _project_id: null as unknown as string,
  });
  if (charge.error)
    throw new StoryError(
      charge.error.message.includes("INSUFFICIENT_CREDITS")
        ? `Kredit tidak cukup. Butuh ${cost} kredit.`
        : "Gagal memotong kredit.",
    );

  // The shared plugin engine: the same installed plugins reach whichever model runs.
  const plugins = await pluginPromptFor(userId, request);
  const route = model.id === "lunexa" ? lunexaRoute(() => {}) : newRoute(slug, () => {}, allowFallback);
  const usage = { input: 0, output: 0 };
  try {
    const text = await callModel(
      model,
      route,
      null,
      system(plugins.section),
      user,
      usage,
      () => {},
      images,
    );
    if (!text.trim()) throw new Error("EMPTY_RESPONSE");
    const summary = summarizeRoute(route);
    return {
      text,
      model:
        model.id === "gemini"
          ? (summary.reported ?? summary.apiModel ?? slug)
          : (route.actual ?? model.slug),
      plugins: plugins.used,
      balance: charge.data as number,
    };
  } catch (e) {
    console.error("[story] model failed", e);
    await supabaseAdmin.rpc("apply_credit_delta", {
      _user_id: userId,
      _amount: cost,
      _kind: "refund",
      _description: `Refund: 3D Story Studio · ${label}`,
      _project_id: null as unknown as string,
    });
    const msg = e instanceof Error ? e.message : "";
    throw new StoryError(
      /429|rate|quota/i.test(msg)
        ? "Model sedang sibuk atau kuota habis. Kredit dikembalikan, coba lagi sebentar lagi."
        : "Model gagal menjawab. Kredit dikembalikan.",
    );
  }
}

export async function generateStoryboard(
  userId: string,
  input: { story: string; model: ModelId; characters: { name: string; description: string }[] },
): Promise<Storyboard & { model: string; plugins: string[]; balance: number }> {
  const cast = input.characters.length
    ? `\n\nSaved characters the user wants to reuse (keep these exact names):\n${input.characters.map((c) => `- ${c.name}: ${c.description}`).join("\n")}`
    : "";
  const res = await run(
    userId,
    input.model,
    "storyboard",
    input.story,
    storyboardSystem,
    `Story:\n${input.story}${cast}`,
  );
  try {
    return {
      ...parseStoryboard(res.text),
      model: res.model,
      plugins: res.plugins,
      balance: res.balance,
    };
  } catch (e) {
    console.error("[story] bad storyboard", e, res.text.slice(0, 500));
    throw new StoryError(
      `Jawaban ${res.model} bukan storyboard yang valid (${e instanceof Error ? e.message : "format salah"}). Coba lagi atau pilih model lain.`,
    );
  }
}

export async function regenerateScene(
  userId: string,
  input: { model: ModelId; story: string; scene: unknown; names: string[]; instruction: string },
): Promise<{ scene: Scene; model: string; balance: number }> {
  const res = await run(
    userId,
    input.model,
    "adegan ulang",
    `${input.instruction} ${input.story}`,
    sceneSystem,
    `Full story:\n${input.story}\n\nCharacters: ${input.names.join(", ")}\n\nCurrent scene JSON:\n${JSON.stringify(input.scene)}\n\nUser instruction for the new version: ${input.instruction || "Make it more cinematic."}`,
  );
  try {
    const raw = extractJson(res.text) as Record<string, unknown>;
    return {
      scene: normalizeScene(Array.isArray(raw["scenes"]) ? raw["scenes"][0] : raw, 0, input.names),
      model: res.model,
      balance: res.balance,
    };
  } catch {
    throw new StoryError(`Jawaban ${res.model} bukan adegan yang valid. Coba lagi.`);
  }
}

const CHARACTER_SPEC = `{"name": string, "description": string, "gender": "male"|"female", "age": ${AGES.map((a) => a.id).join("|")}, "build": ${BUILDS.map((a) => a.id).join("|")}, "skin": "#rrggbb", "hair": "#rrggbb", "hairStyle": ${HAIRSTYLES.map((a) => a.id).join("|")}, "outfit": ${OUTFITS.map((a) => a.id).join("|")}, "top": "#rrggbb", "bottom": "#rrggbb", "headwear": ${HEADWEAR.map((a) => a.id).join("|")}, "glasses": boolean, "mustache": boolean}`;

export async function designCharacter(
  userId: string,
  input: { model: ModelId; text: string; image?: string | undefined },
): Promise<{ character: DraftCharacter; model: string; balance: number }> {
  const res = await run(
    userId,
    input.model,
    input.image ? "karakter dari foto" : "karakter dari teks",
    input.text,
    (extra) =>
      `You design one stylized 3D cartoon character for an Indonesian animated short. ${input.image ? "Base the look on the reference picture (clothing colours, hair, skin tone, accessories)." : ""} Answer with ONE JSON object only, exactly: ${CHARACTER_SPEC}${extra ? `\n\n${extra}` : ""}`,
    input.text || "Describe the character in the picture.",
    input.image ? [input.image] : [],
  );
  try {
    return {
      character: normalizeCharacter(extractJson(res.text)),
      model: res.model,
      balance: res.balance,
    };
  } catch {
    throw new StoryError(`Jawaban ${res.model} bukan data karakter yang valid. Coba lagi.`);
  }
}

// Shared with Animation Studio review (same credits, model routing and refunds).
export { run as runStoryModel };
