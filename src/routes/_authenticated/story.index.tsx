import { useMutation } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Clapperboard, Clock, Film, Loader2, Sparkles, Trash2, Users, Wand2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { AppNav } from "@/components/xynn/AppNav";
import {
  Chip,
  Field,
  Pick,
  fmtTime,
  projectFromStoryboard,
  useCharacters,
  useInvalidateStory,
  useProjects,
  useStoryModels,
  useUserId,
} from "@/components/story/shared";
import type { ModelId } from "@/lib/catalog";
import { generateStoryboardFn } from "@/lib/story.functions";
import { persistStorage, storyDb } from "@/lib/story/db";
import { draftStoryboard } from "@/lib/story/storyboard";
import { ASPECTS, projectDuration, type Aspect } from "@/lib/story/types";

export const Route = createFileRoute("/_authenticated/story/")({
  head: () => ({
    meta: [
      { title: "3D Story Studio — XYNN AI" },
      {
        name: "description",
        content:
          "Tulis cerita, AI membuat storyboard, lalu jadi video animasi 3D kartun Indonesia.",
      },
    ],
  }),
  component: StoryHome,
});

const EXAMPLE =
  "Pak Burhan diam-diam menggeser patok tanah tetangganya pada malam hari. Keesokan paginya Pak Darto, pemilik tanah, mulai curiga melihat patoknya berpindah. Pak Darto mendatangi rumah Pak Burhan dan mengetuk pintu. Pak Burhan pura-pura tidak tahu. Akhirnya Pak RT datang dan mengukur ulang tanah itu.";

function StoryHome() {
  const userId = useUserId();
  const navigate = useNavigate();
  const projects = useProjects();
  const characters = useCharacters();
  const models = useStoryModels();
  const invalidate = useInvalidateStory();
  const generate = useServerFn(generateStoryboardFn);
  const [story, setStory] = useState("");
  const [aspect, setAspect] = useState<Aspect>("9:16");
  const [model, setModel] = useState<ModelId>("gemini");
  const [cast, setCast] = useState<string[]>([]);

  const allowed = models.data?.models.filter((m) => m.allowed) ?? [];
  const chosen = models.data?.models.find((m) => m.id === model);

  const ai = useMutation({
    mutationFn: async () => {
      if (!userId) throw new Error("Masuk dulu.");
      const reuse = (characters.data ?? [])
        .filter((c) => cast.includes(c.id))
        .map((c) => ({ name: c.name, description: c.description }));
      const sb = await generate({ data: { story, model, characters: reuse } });
      void persistStorage();
      return projectFromStoryboard(userId, sb, story, { aspect, generatedBy: sb.model });
    },
    onSuccess: (p) => {
      invalidate();
      toast.success(`Storyboard "${p.title}" siap: ${p.scenes.length} adegan.`);
      void navigate({ to: "/story/$id", params: { id: p.id } });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const offline = useMutation({
    mutationFn: async () => {
      if (!userId) throw new Error("Masuk dulu.");
      return projectFromStoryboard(userId, draftStoryboard(story), story, {
        aspect,
        generatedBy: "",
      });
    },
    onSuccess: (p) => {
      invalidate();
      void navigate({ to: "/story/$id", params: { id: p.id } });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  async function remove(id: string, title: string) {
    if (!userId || !confirm(`Hapus proyek "${title}"?`)) return;
    await storyDb.deleteProject(userId, id);
    invalidate();
  }

  const busy = ai.isPending || offline.isPending;
  return (
    <div className="min-h-screen bg-background pb-28 sm:pb-10">
      <AppNav />
      <div className="dot-grid border-b">
        <div className="mx-auto max-w-[1100px] px-4 py-10">
          <p className="label-mono text-primary">3D Story Studio</p>
          <h1 className="mt-2 text-3xl font-extrabold leading-tight sm:text-5xl">
            Cerita jadi film animasi 3D
          </h1>
          <p className="mt-2 max-w-2xl text-muted-foreground">
            Tulis ceritanya. AI membagi jadi adegan, membuat tokoh yang konsisten, memilih lokasi
            kampung, kamera, dialog dan suara. Setelah itu kamu edit dan export video.
          </p>
        </div>
      </div>

      <main className="mx-auto grid max-w-[1100px] gap-10 px-4 py-8">
        <section className="rounded-2xl border bg-card p-4 sm:p-6">
          <Field label="Cerita">
            <Textarea
              value={story}
              onChange={(e) => setStory(e.target.value)}
              rows={7}
              maxLength={6000}
              placeholder={EXAMPLE}
              className="text-base"
            />
          </Field>
          <div className="mt-1 flex justify-between text-xs text-muted-foreground">
            <button
              type="button"
              className="hover:text-foreground"
              onClick={() => setStory(EXAMPLE)}
            >
              Pakai contoh cerita
            </button>
            <span>{story.length}/6000</span>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Field label="Model AI">
              <Pick
                value={model}
                onChange={setModel}
                options={(
                  models.data?.models ?? [
                    { id: "gemini", name: "Google Gemini", allowed: true, plan: "Free" },
                  ]
                ).map((m) => ({
                  id: m.id,
                  label: m.allowed ? m.name : `${m.name} · paket ${m.plan}`,
                }))}
              />
            </Field>
            <Field label="Format video">
              <Pick value={aspect} onChange={setAspect} options={ASPECTS} />
            </Field>
          </div>
          {chosen && !chosen.allowed ? (
            <p className="mt-2 text-xs text-destructive">
              {chosen.name} belum termasuk paket {models.data?.plan}. Pilih model lain.
            </p>
          ) : null}

          {(characters.data?.length ?? 0) > 0 ? (
            <div className="mt-4">
              <p className="text-xs font-medium text-muted-foreground">
                Pakai karakter tersimpan (nama & penampilan tetap sama)
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {characters.data!.map((c) => (
                  <Chip
                    key={c.id}
                    active={cast.includes(c.id)}
                    onClick={() =>
                      setCast((x) =>
                        x.includes(c.id) ? x.filter((i) => i !== c.id) : [...x, c.id],
                      )
                    }
                  >
                    {c.name}
                  </Chip>
                ))}
              </div>
            </div>
          ) : null}

          <div className="mt-5 flex flex-col gap-2 sm:flex-row">
            <Button
              size="lg"
              disabled={busy || story.trim().length < 10 || !allowed.some((m) => m.id === model)}
              onClick={() => ai.mutate()}
            >
              {ai.isPending ? <Loader2 className="animate-spin" /> : <Sparkles />}
              {ai.isPending
                ? "AI sedang menyusun storyboard…"
                : `Buat storyboard dengan AI${models.data ? ` · ${models.data.cost} kredit` : ""}`}
            </Button>
            <Button
              size="lg"
              variant="outline"
              disabled={busy || story.trim().length < 10}
              onClick={() => offline.mutate()}
            >
              <Wand2 /> Draf cepat tanpa AI
            </Button>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Draf tanpa AI hanya memecah kalimat dengan aturan sederhana, gratis. Plugin aktif di
            Plugin Hub ikut dipakai model mana pun yang kamu pilih. Proyek dan karakter disimpan di
            perangkat ini (browser), belum tersinkron ke akun.
          </p>
        </section>

        <section>
          <div className="flex items-end justify-between gap-3">
            <h2 className="flex items-center gap-2 text-2xl font-bold">
              <Film className="size-5 text-primary" /> My Projects
            </h2>
            <Link
              to="/characters"
              className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
            >
              <Users className="size-4" /> My Characters
            </Link>
          </div>
          {projects.data && projects.data.length === 0 ? (
            <p className="mt-4 rounded-2xl border border-dashed p-6 text-sm text-muted-foreground">
              Belum ada film. Tulis cerita di atas untuk membuat yang pertama.
            </p>
          ) : (
            <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {(projects.data ?? []).map((p) => (
                <li
                  key={p.id}
                  className="group relative rounded-2xl border bg-card p-4 transition-colors hover:border-primary/50"
                >
                  <Link to="/story/$id" params={{ id: p.id }} className="block">
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Clapperboard className="size-3.5" /> {p.aspect} · {p.scenes.length} adegan ·{" "}
                      <Clock className="size-3.5" /> {fmtTime(projectDuration(p))}
                    </div>
                    <p className="mt-2 line-clamp-1 font-semibold">{p.title}</p>
                    <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                      {p.logline || p.story}
                    </p>
                    <p className="mt-2 text-xs text-muted-foreground">
                      {p.generatedBy ? `Storyboard: ${p.generatedBy}` : "Draf tanpa AI"} ·{" "}
                      {new Date(p.updatedAt).toLocaleDateString("id-ID")}
                    </p>
                  </Link>
                  <button
                    type="button"
                    aria-label="Hapus proyek"
                    onClick={() => remove(p.id, p.title)}
                    className="absolute right-3 top-3 rounded-full p-1.5 text-muted-foreground opacity-70 hover:bg-destructive/10 hover:text-destructive group-hover:opacity-100"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
