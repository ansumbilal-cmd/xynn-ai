import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { publish, readPublication, unpublish } from "./publish.server";

const SLUG = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;

export const publishProject = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ projectId: z.string().uuid(), slug: z.string().regex(SLUG) }).parse(d))
  .handler(async ({ data, context }) => publish(context.userId, data.projectId, data.slug));

export const unpublishProject = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ projectId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await unpublish(context.userId, data.projectId);
    return { ok: true };
  });

/** Public read of a published page; returns only what the page shows. */
export const getPublication = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ slug: z.string().regex(SLUG) }).parse(d))
  .handler(async ({ data }) => readPublication(data.slug));
