import { createFileRoute } from "@tanstack/react-router";
import { Suspense, lazy, useEffect, useState } from "react";
import { AppNav } from "@/components/xynn/AppNav";

// three.js, WebCodecs and canvases only exist in the browser: load the studio on the client.
const AnimationStudio = lazy(() => import("@/components/animation/AnimationStudio"));

export const Route = createFileRoute("/_authenticated/animation")({
  head: () => ({
    meta: [
      { title: "Animation Studio — XYNN AI" },
      {
        name: "description",
        content:
          "Animasi 3D 9:16 dari SceneSpec JSON, render MP4 frame demi frame, dan review AI otomatis.",
      },
    ],
  }),
  component: AnimationPage,
});

function AnimationPage() {
  const [client, setClient] = useState(false);
  useEffect(() => setClient(true), []);
  return (
    <div className="min-h-screen bg-background">
      <AppNav />
      <main className="mx-auto max-w-[1280px] px-4 py-6 lg:py-10">
        <p className="label-mono text-primary">Creative Design</p>
        <h1 className="mt-1 text-3xl font-extrabold sm:text-4xl">Animation Studio</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Tulis SceneSpec, lihat preview 3D 9:16, render MP4 1080×1920 frame demi frame, lalu
          biarkan Gemini memeriksa hasilnya dan memperbaiki detik yang bermasalah.
        </p>
        <div className="mt-6">
          {client ? (
            <Suspense fallback={<p className="text-sm text-muted-foreground">Memuat studio 3D…</p>}>
              <AnimationStudio />
            </Suspense>
          ) : (
            <p className="text-sm text-muted-foreground">Memuat studio 3D…</p>
          )}
        </div>
      </main>
    </div>
  );
}
