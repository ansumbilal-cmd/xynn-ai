import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const Body = z.object({
  projectId: z.string().uuid(),
  prompt: z
    .string()
    .trim()
    .min(1, "Pesan masih kosong.")
    .max(
      200_000,
      "Pesan terlalu panjang (maks. 200.000 karakter). Kurangi teks, lampiran, atau isi Brankas Skill.",
    ),
  kind: z.enum(["build", "chat", "plan"]).default("build"),
  images: z
    .array(
      z
        .string()
        .max(1_400_000, "Salah satu foto terlalu besar. Pakai foto yang lebih kecil.")
        .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/, "Format foto tidak didukung."),
    )
    .max(3, "Maksimal 3 foto per pesan.")
    .default([]),
});

// Streams real build events as newline-delimited JSON. Called by the workspace screen.
// The work does not stop when the browser disconnects: emit() just stops writing, and progress keeps being saved.
export const Route = createFileRoute("/api/build")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { verifyUser, runBuild } = await import("@/lib/build.server");
        const userId = await verifyUser(request);
        if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401 });
        const parsed = Body.safeParse(await request.json().catch(() => null));
        if (!parsed.success)
          return Response.json(
            { error: parsed.error.issues[0]?.message ?? "Permintaan tidak valid." },
            { status: 400 },
          );

        const encoder = new TextEncoder();
        const stream = new ReadableStream<Uint8Array>({
          async start(controller) {
            let open = true;
            const emit = (event: unknown) => {
              if (!open) return;
              try {
                controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
              } catch {
                open = false;
              }
            };
            try {
              await runBuild(
                {
                  userId,
                  projectId: parsed.data.projectId,
                  prompt: parsed.data.prompt,
                  kind: parsed.data.kind,
                  images: parsed.data.images,
                },
                emit,
              );
            } catch (error) {
              console.error("[build] unhandled", error);
              emit({
                type: "error",
                message: "Build gagal karena kesalahan di server.",
                refunded: false,
              });
            } finally {
              open = false;
              try {
                controller.close();
              } catch {
                /* already closed */
              }
            }
          },
        });
        return new Response(stream, {
          headers: {
            "content-type": "application/x-ndjson; charset=utf-8",
            "cache-control": "no-store",
          },
        });
      },
    },
  },
});
            
