import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MODEL_IDS } from "./catalog";

async function guard<T>(fn: () => Promise<T>): Promise<T> {
  const { StoryError } = await import("./story.server");
  try {
    return await fn();
  } catch (e) {
    if (e instanceof StoryError) throw new Error(e.message);
    console.error("[story]", e);
    throw new Error("3D Story Studio gagal memproses permintaan ini.");
  }
}

const ModelId = z.enum(MODEL_IDS);

export const storyModelsFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) =>
    guard(async () => (await import("./story.server")).storyModels(context.userId)),
  );

export const generateStoryboardFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        story: z.string().trim().min(10, "Cerita terlalu pendek.").max(6000),
        model: ModelId,
        characters: z
          .array(z.object({ name: z.string().max(40), description: z.string().max(300) }))
          .max(8)
          .default([]),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) =>
    guard(async () => (await import("./story.server")).generateStoryboard(context.userId, data)),
  );

export const regenerateSceneFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        model: ModelId,
        story: z.string().max(6000),
        scene: z.unknown(),
        names: z.array(z.string().max(40)).max(12),
        instruction: z.string().max(500).default(""),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) =>
    guard(async () => (await import("./story.server")).regenerateScene(context.userId, data)),
  );

export const designCharacterFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        model: ModelId,
        text: z.string().max(1500).default(""),
        image: z
          .string()
          .max(1_500_000)
          .regex(/^data:image\/(jpeg|png|webp);base64,/)
          .optional(),
      })
      .refine((v) => v.text.trim() || v.image, "Tulis deskripsi atau pilih foto.")
      .parse(d),
  )
  .handler(async ({ context, data }) =>
    guard(async () => (await import("./story.server")).designCharacter(context.userId, data)),
  );
