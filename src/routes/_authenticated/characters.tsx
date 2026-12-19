import { useMutation } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Box, ImagePlus, Loader2, Plus, Save, Sparkles, Trash2, UserRound } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { AppNav } from "@/components/xynn/AppNav";
import {
  Chip,
  Field,
  Pick,
  shrinkImage,
  toCharacter,
  useCharacters,
  useInvalidateStory,
  useMounted,
  useStoryModels,
  useUserId,
} from "@/components/story/shared";
import { useStoryPlayer } from "@/components/story/useStoryPlayer";
import type { ModelId } from "@/lib/catalog";
import { designCharacterFn } from "@/lib/story.functions";
import { persistStorage, storyDb } from "@/lib/story/db";
import { normalizeCharacter } from "@/lib/story/storyboard";
import {
  ACTIONS,
  AGES,
  BUILDS,
  EXPRESSIONS,
  HAIRSTYLES,
  HEADWEAR,
  OUTFITS,
  type Action,
  type Character,
  type Expression,
  type StoryProject,
} from "@/lib/story/types";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/characters")({
  head: () => ({
    meta: [
      { title: "My Characters — XYNN AI" },
      {
        name: "description",
        content: "Karakter 3D yang bisa dipakai ulang di semua film 3D Story Studio.",
      },
    ],
  }),
  component: Characters,
});

function blank(): Character {
  return toCharacter(normalizeCharacter({ name: "Tokoh baru" }));
}

function Characters() {
  const userId = useUserId();
  const mounted = useMounted();
  const list = useCharacters();
  const invalidate = useInvalidateStory();
  const [edit, setEdit] = useState<Character | null>(null);
  useEffect(() => {
    if (!edit && list.data) setEdit(list.data[0] ?? blank());
  }, [list.data, edit]);

  async function save(c: Character) {
    if (!userId) return;
    await storyDb.saveCharacter(userId, c);
    void persistStorage();
    invalidate();
    toast.success(`${c.name} tersimpan.`);
  }
  async function remove(c: Character) {
    if (!userId || !confirm(`Hapus ${c.name}? Adegan yang memakainya akan kehilangan tokoh ini.`))
      return;
    await storyDb.deleteCharacter(userId, c.id);
    if (c.modelKey) await storyDb.deleteAsset(userId, c.modelKey);
    invalidate();
    setEdit(null);
  }

  return (
    <div className="min-h-screen bg-background pb-28 sm:pb-10">
      <AppNav />
      <main className="mx-auto max-w-[1300px] px-4 py-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="label-mono text-primary">3D Story Studio</p>
            <h1 className="text-3xl font-extrabold">My Characters</h1>
            <p className="text-sm text-muted-foreground">
              Satu identitas per tokoh: tampilannya sama di setiap adegan dan proyek. Tersimpan di
              perangkat ini.
            </p>
          </div>
          <Button onClick={() => setEdit(blank())}>
            <Plus /> Karakter baru
          </Button>
        </div>

        <div className="mt-5 flex gap-2 overflow-x-auto pb-2">
          {(list.data ?? []).map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setEdit(c)}
              className={cn(
                "flex shrink-0 items-center gap-2 rounded-full border py-1 pl-1 pr-3 text-sm",
                edit?.id === c.id ? "border-primary bg-primary/10" : "hover:border-primary/40",
              )}
            >
              {c.refImage ? (
                <img src={c.refImage} alt="" className="size-7 rounded-full object-cover" />
              ) : (
                <span
                  className="grid size-7 place-items-center rounded-full"
                  style={{ background: c.top }}
                >
                  <UserRound className="size-4 text-white" />
                </span>
              )}
              {c.name}
              {c.modelKey ? <Box className="size-3.5 text-primary" /> : null}
            </button>
          ))}
        </div>

        {edit && mounted && userId ? (
          <Editor
            key={edit.id}
            initial={edit}
            userId={userId}
            isNew={!list.data?.some((c) => c.id === edit.id)}
            onSave={save}
            onRemove={remove}
          />
        ) : null}
      </main>
    </div>
  );
}

function Editor({
  initial,
  userId,
  isNew,
  onSave,
  onRemove,
}: {
  initial: Character;
  userId: string;
  isNew: boolean;
  onSave: (c: Character) => Promise<void>;
  onRemove: (c: Character) => void;
}) {
  const [c, setC] = useState(initial);
  const [action, setAction] = useState<Action>("talk");
  const [expression, setExpression] = useState<Expression>("happy");
  const [prompt, setPrompt] = useState("");
  const [model, setModel] = useState<ModelId>("gemini");
  const [clips, setClips] = useState<string[] | null>(null);
  const models = useStoryModels();
  const design = useServerFn(designCharacterFn);
  const photoRef = useRef<HTMLInputElement>(null);
  const glbRef = useRef<HTMLInputElement>(null);
  const set = (p: Partial<Character>) => setC((x) => ({ ...x, ...p }));

  const ai = useMutation({
    mutationFn: async (image?: string) =>
      design({ data: { model, text: prompt || c.description, ...(image ? { image } : {}) } }),
    onSuccess: (r) => {
      setC((x) => ({
        ...x,
        ...r.character,
        name: x.name !== "Tokoh baru" && !prompt ? x.name : r.character.name,
      }));
      toast.success(`Karakter dirancang oleh ${r.model}. Simpan kalau sudah cocok.`);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  async function onPhoto(f: File) {
    try {
      const [big, thumb] = await Promise.all([shrinkImage(f, 768), shrinkImage(f, 160, 0.8)]);
      set({ refImage: thumb });
      ai.mutate(big);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Foto gagal dibaca.");
    }
  }
  async function onGlb(f: File) {
    if (f.size > 40 * 1024 * 1024) return void toast.error("Model terlalu besar (maks. 40 MB).");
    const buf = await f.arrayBuffer();
    const head = new TextDecoder().decode(buf.slice(0, 4));
    if (head !== "glTF" && !f.name.toLowerCase().endsWith(".gltf"))
      return void toast.error("Pilih file .glb atau .gltf.");
    if (
      f.name.toLowerCase().endsWith(".gltf") &&
      /"uri"\s*:\s*"(?!data:)/.test(new TextDecoder().decode(buf))
    )
      return void toast.error(
        "File .gltf ini memakai file terpisah (.bin/tekstur). Ekspor ulang sebagai .glb.",
      );
    try {
      const { loadGlbCharacter } = await import("@/lib/story/engine/character");
      const rig = await loadGlbCharacter(c, buf);
      setClips(rig.clips);
      rig.dispose();
    } catch (e) {
      return void toast.error(e instanceof Error ? e.message : "Model tidak bisa dibaca.");
    }
    const key = `model_${c.id}_${Date.now()}`;
    await storyDb.putAsset(userId, {
      key,
      name: f.name,
      type: "model/gltf-binary",
      blob: new Blob([buf]),
      createdAt: Date.now(),
    });
    if (c.modelKey) void storyDb.deleteAsset(userId, c.modelKey);
    set({ modelKey: key, modelName: f.name });
    toast.success("Model 3D diimpor. Simpan karakter untuk memakainya.");
  }

  const preview = useMemo<StoryProject>(
    () => ({
      id: "preview",
      title: "",
      story: "",
      logline: "",
      aspect: "1:1",
      resolution: 720,
      characterIds: [c.id],
      scenes: [
        {
          id: "preview-scene",
          title: "",
          environment: {
            kind: "village",
            description: "",
            time: "day",
            weather: "clear",
            props: [],
          },
          camera: action === "walk" || action === "run" ? "tracking" : "orbit",
          duration: 6,
          actors: [
            {
              characterId: c.id,
              action,
              expression,
              from: "center",
              to: action === "walk" || action === "run" ? "right" : "center",
            },
          ],
          lines: [
            {
              speaker: action === "talk" ? c.id : "narrator",
              text: action === "talk" ? "Halo, saya siap tampil." : "",
            },
          ],
          sfx: [],
        },
      ],
      music: "none",
      musicVolume: 0,
      sfxVolume: 0,
      subtitles: false,
      generatedBy: "",
      createdAt: 0,
      updatedAt: 0,
    }),
    [c.id, action, expression],
  );
  const chars = useMemo(() => [c], [c]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useStoryPlayer(canvas, preview, chars, userId, { quality: 0.6, loop: true });
  const { ready, play } = engine;
  useEffect(() => {
    if (ready) void play(0);
  }, [ready, preview, play]);

  const colors: [keyof Character, string][] = [
    ["skin", "Kulit"],
    ["hair", "Rambut"],
    ["top", "Baju"],
    ["bottom", "Celana / rok"],
  ];
  return (
    <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,1fr)_420px]">
      <div className="space-y-3">
        <div className="grid place-items-center rounded-2xl border bg-black/90 p-2">
          {engine.error ? (
            <p className="p-10 text-sm text-destructive">{engine.error}</p>
          ) : (
            <canvas ref={canvas} className="aspect-square h-auto w-full max-w-[560px] rounded-lg" />
          )}
        </div>
        {engine.warnings.map((w) => (
          <p key={w} className="text-xs text-amber-500">
            {w}
          </p>
        ))}
        <div className="flex flex-wrap gap-1.5">
          {ACTIONS.map((a) => (
            <Chip key={a.id} active={action === a.id} onClick={() => setAction(a.id)}>
              {a.label}
            </Chip>
          ))}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {EXPRESSIONS.map((e) => (
            <Chip key={e.id} active={expression === e.id} onClick={() => setExpression(e.id)}>
              {e.label}
            </Chip>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          Pratinjau memutar karakter di set desa. Simpan dulu agar perubahan juga dipakai di film.
        </p>
      </div>

      <div className="space-y-3">
        <div className="grid gap-3 rounded-2xl border bg-card p-4">
          <p className="text-sm font-semibold">Buat dengan AI</p>
          <Textarea
            rows={3}
            value={prompt}
            maxLength={1500}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="mis. Pak Burhan, 50 tahun, gemuk, berkumis, peci hitam, batik coklat, licik"
          />
          <Field label="Model">
            <Pick
              value={model}
              onChange={setModel}
              options={(models.data?.models ?? [])
                .filter((m) => m.allowed)
                .map((m) => ({ id: m.id, label: m.name }))}
            />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              disabled={ai.isPending || (!prompt.trim() && !c.description)}
              onClick={() => ai.mutate(undefined)}
            >
              {ai.isPending ? <Loader2 className="animate-spin" /> : <Sparkles />} Dari teks
              {models.data ? ` · ${models.data.cost} kredit` : ""}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={ai.isPending}
              onClick={() => photoRef.current?.click()}
            >
              <ImagePlus /> Dari foto referensi
            </Button>
          </div>
          {c.refImage ? (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <img src={c.refImage} alt="Referensi" className="size-12 rounded-lg object-cover" />{" "}
              Foto referensi tersimpan bersama karakter.
            </div>
          ) : null}
          <input
            ref={photoRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void onPhoto(f);
            }}
          />
        </div>

        <div className="grid gap-3 rounded-2xl border bg-card p-4">
          <Field label="Nama">
            <Input value={c.name} maxLength={40} onChange={(e) => set({ name: e.target.value })} />
          </Field>
          <Field label="Deskripsi">
            <Textarea
              rows={2}
              value={c.description}
              maxLength={300}
              onChange={(e) => set({ description: e.target.value })}
            />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Gender">
              <Pick
                value={c.gender}
                onChange={(gender) => set({ gender })}
                options={[
                  { id: "male", label: "Laki-laki" },
                  { id: "female", label: "Perempuan" },
                ]}
              />
            </Field>
            <Field label="Usia">
              <Pick value={c.age} onChange={(age) => set({ age })} options={AGES} />
            </Field>
            <Field label="Badan">
              <Pick value={c.build} onChange={(build) => set({ build })} options={BUILDS} />
            </Field>
            <Field label="Rambut">
              <Pick
                value={c.hairStyle}
                onChange={(hairStyle) => set({ hairStyle })}
                options={HAIRSTYLES}
              />
            </Field>
            <Field label="Pakaian">
              <Pick value={c.outfit} onChange={(outfit) => set({ outfit })} options={OUTFITS} />
            </Field>
            <Field label="Penutup kepala">
              <Pick
                value={c.headwear}
                onChange={(headwear) => set({ headwear })}
                options={HEADWEAR}
              />
            </Field>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {colors.map(([k, label]) => (
              <label key={k} className="grid gap-1 text-center text-[11px] text-muted-foreground">
                <input
                  type="color"
                  value={c[k] as string}
                  onChange={(e) => set({ [k]: e.target.value } as Partial<Character>)}
                  className="h-9 w-full cursor-pointer rounded-md border bg-transparent"
                />
                {label}
              </label>
            ))}
          </div>
          <label className="flex items-center justify-between text-sm">
            Kacamata <Switch checked={c.glasses} onCheckedChange={(glasses) => set({ glasses })} />
          </label>
          <label className="flex items-center justify-between text-sm">
            Kumis <Switch checked={c.mustache} onCheckedChange={(mustache) => set({ mustache })} />
          </label>
        </div>

        <div className="grid gap-2 rounded-2xl border bg-card p-4">
          <p className="text-sm font-semibold">Model 3D sendiri (GLB / GLTF)</p>
          <p className="text-xs text-muted-foreground">
            Animasi di dalam file dipakai otomatis: idle, walk, run, sit, talk (dicocokkan dari nama
            klip). Ekspresi wajah dan baju hanya berlaku untuk karakter bawaan.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => glbRef.current?.click()}>
              <Box /> {c.modelKey ? "Ganti model" : "Impor model"}
            </Button>
            {c.modelKey ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  void storyDb.deleteAsset(userId, c.modelKey!);
                  set({ modelKey: undefined, modelName: undefined });
                  setClips(null);
                }}
              >
                <Trash2 /> Pakai karakter bawaan
              </Button>
            ) : null}
          </div>
          {c.modelName ? (
            <p className="text-xs text-primary">
              {c.modelName}
              {clips
                ? ` · ${clips.length ? `animasi: ${clips.join(", ")}` : "tanpa animasi (diam)"}`
                : ""}
            </p>
          ) : null}
          <input
            ref={glbRef}
            type="file"
            accept=".glb,.gltf,model/gltf-binary,model/gltf+json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void onGlb(f);
            }}
          />
        </div>

        <div className="flex gap-2">
          <Button
            className="flex-1"
            onClick={() => onSave({ ...c, name: c.name.trim() || "Tanpa nama" })}
          >
            <Save /> Simpan karakter
          </Button>
          {!isNew ? (
            <Button variant="outline" onClick={() => onRemove(c)} aria-label="Hapus karakter">
              <Trash2 />
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
