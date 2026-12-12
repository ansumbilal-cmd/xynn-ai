import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { chatCost, resolveAccess, settleStaleBuilds } from "./build.server";

/** What the signed-in user's plan allows. The build server enforces the same values. */
export const getAccess = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const [access, chat] = await Promise.all([resolveAccess(context.userId), chatCost()]);
    return { planId: access.planId, planName: access.planName, models: access.models, geminiLabel: access.geminiLabel, chatCost: chat, quota: access.monthlyCredits > 0 ? access.monthlyCredits : access.dailyCredits };
  });

/** Close this user's interrupted runs (refunding them) and say which ones, so the screen can restart them. */
export const settleBuilds = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => settleStaleBuilds(context.userId));
