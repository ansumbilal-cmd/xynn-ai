import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { chatCost, handleModelCommand, resolveAccess, settleStaleBuilds } from "./build.server";
import { applyModelCommand, modelState } from "./model-prefs.server";

/** What the signed-in user's plan allows. The build server enforces the same values. */
export const getAccess = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const [access, chat] = await Promise.all([resolveAccess(context.userId), chatCost()]);
    return {
      planId: access.planId,
      planName: access.planName,
      models: access.models,
      geminiLabel: access.geminiLabel,
      chatCost: chat,
      quota: access.monthlyCredits > 0 ? access.monthlyCredits : access.dailyCredits,
    };
  });

/** Close this user's interrupted runs (refunding them) and say which ones, so the screen can restart them. */
export const settleBuilds = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => settleStaleBuilds(context.userId));

/** The saved Gemini choice plus live availability of every version: what the AI Model page and chat box show. */
export const getModelState = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const access = await resolveAccess(context.userId);
    return modelState(context.userId, access.geminiSlug);
  });

const Choice = z.discriminatedUnion("type", [
  z.object({ type: z.literal("select"), versionId: z.string().min(1).max(80) }),
  z.object({ type: z.enum(["auto", "default", "lock", "unlock", "previous"]) }),
]);

/** A choice made on the AI Model page. Same rules and same storage as the chat commands. */
export const setModelChoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => Choice.parse(d))
  .handler(async ({ context, data }) => {
    const access = await resolveAccess(context.userId);
    const r = await applyModelCommand(data, {
      userId: context.userId,
      planSlug: access.geminiSlug,
      allowedModels: access.models,
      project: null,
      running: false,
    });
    return { ok: r.ok, message: r.message };
  });

/** A chat message that is a model command. Works while a build runs; the change applies to the next build. */
export const runModelCommand = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ projectId: z.string().uuid(), text: z.string().min(1).max(200) }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const r = await handleModelCommand(context.userId, data.projectId, data.text);
    if (!r) return { handled: false as const, ok: false, message: "" };
    return { handled: true as const, ok: r.ok, message: r.message };
  });
