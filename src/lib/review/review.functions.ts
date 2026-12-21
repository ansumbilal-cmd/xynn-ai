// Server functions (they run on the Lovable Cloud worker, like an edge function) for the Animation Studio
// review. The browser only sends pictures and data; the model keys stay on the server.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function guard<T>(fn: () => Promise<T>): Promise<T> {
  const { ReviewError } = await import("./review.server");
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ReviewError) throw new Error(e.message);
    console.error("[animation-review]", e);
    throw new Error("Review AI gagal memproses permintaan ini.");
  }
}

export const reviewSheetFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        sheet: z.number().int().min(1).max(60),
        seconds: z.array(z.number().int().min(0).max(600)).min(1).max(12),
        image: z
          .string()
          .max(3_000_000, "Gambar sheet terlalu besar.")
          .regex(/^data:image\/jpeg;base64,/),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) =>
    guard(async () => (await import("./review.server")).reviewSheet(context.userId, data)),
  );

const Issue = z.object({
  t: z.number().min(0).max(600),
  masalah: z.string().max(300),
  saran_perbaikan: z.string().max(300).default(""),
});

export const fixSceneFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        spec: z.unknown(),
        issues: z.array(Issue).min(1).max(60),
        ranges: z.array(z.tuple([z.number(), z.number()])).max(60),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) =>
    guard(async () => {
      const { normalizeSceneSpec } = await import("../sceneSpec");
      const { spec } = normalizeSceneSpec(data.spec);
      return (await import("./review.server")).fixScene(context.userId, {
        spec,
        issues: data.issues,
        ranges: data.ranges,
      });
    }),
  );
