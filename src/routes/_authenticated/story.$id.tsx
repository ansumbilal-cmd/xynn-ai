import { Link, createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  Copy,
  Download,
  Loader2,
  AudioLines,
  Mic,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Square,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { AppNav } from "@/components/xynn/AppNav";
import {
  Chip,
  Field,
  Pick,
  fmtTime,
  useCharacters,
  useInvalidateStory,
  useMounted,
  useStoryModels,
  useUserId,
} from "@/components/story/shared";
import { useStoryPlayer } from "@/components/story/useStoryPlayer";
import type { ModelId } from "@/lib/catalog";
import { regenerateSceneFn } from "@/lib/story.functions";
import { sliceAudioBySilence } from "@/lib/story/audio-slicer";
import { storyDb } from "@/lib/story/db";
import {
  ACTIONS,
  ASPECTS,
  CAMERAS,
  ENV_KINDS,
  EXPRESSIONS,
  MARKS,
  MUSIC,
  PROPS,
  SFX,
  TIMES,
  WEATHERS,
  outputSize,
  projectDuration,
  uid,
  type Actor,
  type Scene,
  type StoryProject,
} from "@/lib/story/types";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/story/$id")({
  head: () => ({ meta: [{ title: "Editor film — 3D Story Studio" }] }),
  component: Editor,
});

function Editor() {
  const { id } = Route.useParams();
  const userId = useUserId();
  const mounted = useMounted();
  const [project, setProject] = useState<StoryProject | null>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    if (!userId) return;
    void storyDb.getProject(userId, id).then((p) => (p ? setProject(p) : setMissing(true)));
  }, [userId, id]);
  if (missing)
    return (
      <div className="min-h-screen bg-background">
        <AppNav />
        <main className="mx-auto max-w-lg px-4 py-16 text-center">
          <p className="text-lg font-semibold">Proyek tidak ditemukan di perangkat ini.</p>
          <p className="mt-2 text-sm text-muted-foreground">
            Proyek 3D Story disimpan di browser tempat proyek dibuat.
          </p>
          <Button asChild className="mt-6">
            <Link to="/story">Kembali ke 3D Story Studio</Link>
          </Button>
        </main>
      </div>
    );
  if (!project || !mounted || !userId)
    return (
      <div className="min-h-screen bg-background">
        <AppNav />
        <div className="grid place-items-center py-24 text-muted-foreground">
          <Loader2 className="animate-spin" />
        </div>
      </div>
    );
  return <Studio initial={project} userId={userId} />;
}

function Studio({ initial, userId }: { initial: StoryProject; userId: string }) {
  const [project, setProject] = useState(initial);
  const [sel, setSel] = useState(0);
  const characters = useCharacters();
  const invalidate = useInvalidateStory();
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useStoryPlayer(canvas, project, characters.data, userId);
  const total = projectDuration(project);
  const scene = project.scenes[Math.min(sel, project.scenes.length - 1)];
  const cast = useMemo(
    () => (characters.data ?? []).filter((c) => project.characterIds.includes(c.id)),
    [characters.data, project.characterIds],
  );
  const nameOf = (cid: string) =>
    cid === "narrator"
      ? "Narator"
      : (characters.data?.find((c) => c.id === cid)?.name ?? "(karakter terhapus)");

  // Autosave
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const t = setTimeout(
      () =>
        void storyDb
          .saveProject(userId, project)
          .then(invalidate)
          .catch((e: Error) => toast.error(`Gagal menyimpan: ${e.message}`)),
      500,
    );
    return () => clearTimeout(t);
  }, [project, userId]); // eslint-disable-line react-hooks/exhaustive-deps

  const patch = (p: Partial<StoryProject>) => setProject((x) => ({ ...x, ...p }));
  const patchScene = (i: number, s: Partial<Scene>) =>
    setProject((x) => ({
      ...x,
      scenes: x.scenes.map((sc, k) => (k === i ? { ...sc, ...s } : sc)),
    }));
  const startOf = (i: number) => project.scenes.slice(0, i).reduce((n, s) => n + s.duration, 0);
  const select = (i: number) => {
    setSel(i);
    engine.pause();
    engine.seek(startOf(i) + 0.4);
  };
  // Follow the playhead
  useEffect(() => {
    if (!engine.playing) return;
    let t = 0;
    for (let i = 0; i < project.scenes.length; i++) {
      t += project.scenes[i]!.duration;
      if (engine.time < t) {
        if (i !== sel) setSel(i);
        break;
      }
    }
  }, [engine.time, engine.playing]); // eslint-disable-line react-hooks/exhaustive-deps

  function move(i: number, d: -1 | 1) {
    const j = i + d;
    if (j < 0 || j >= project.scenes.length) return;
    const s = [...project.scenes];
    [s[i], s[j]] = [s[j]!, s[i]!];
    patch({ scenes: s });
    setSel(j);
  }
  function duplicate(i: number) {
    const s = [...project.scenes];
    s.splice(i + 1, 0, {
      ...structuredClone(s[i]!),
      id: uid("sc_"),
      title: `${s[i]!.title} (salinan)`,
      voiceKey: undefined,
    });
    patch({ scenes: s });
    setSel(i + 1);
  }
  function remove(i: number) {
    if (project.scenes.length <= 1) return void toast.error("Film butuh minimal satu adegan.");
    patch({ scenes: project.scenes.filter((_, k) => k !== i) });
    setSel(Math.max(0, i - 1));
  }
  function newScene(scenes: Scene[], duration = 5): Scene {
    const last = scenes[scenes.length - 1];
    return {
      id: uid("sc_"),
      title: `Adegan ${scenes.length + 1}`,
      environment: last
        ? { ...last.environment, props: [...last.environment.props] }
        : { kind: "village", description: "", time: "day", weather: "clear", props: [] },
      camera: "dolly-in",
      duration,
      actors: cast[0]
        ? [
            {
              characterId: cast[0].id,
              action: "idle",
              expression: "neutral",
              from: "center",
              to: "center",
            },
          ]
        : [],
      lines: [{ speaker: "narrator", text: "" }],
      sfx: [],
    };
  }
  function addScene() {
    patch({ scenes: [...project.scenes, newScene(project.scenes)] });
    setSel(project.scenes.length);
  }
  /** Smart Audio Slicer: one long narration becomes one voice clip per scene, scenes added as needed. */
  async function importNarration(file: File, minSilenceMs: number): Promise<number> {
    engine.pause();
    const parts = await sliceAudioBySilence(file, { minSilenceMs });
    const stamp = Date.now();
    const base = file.name.replace(/\.[^.]+$/, "").slice(0, 40) || "narasi";
    const keys: string[] = [];
    for (const [i, seg] of parts.entries()) {
      const key = `voice_split_${stamp}_${i}`;
      await storyDb.putAsset(userId, {
        key,
        name: `Voice Scene ${i + 1} · ${base}`,
        type: "audio/wav",
        blob: seg.blob,
        createdAt: Date.now(),
      });
      keys.push(key);
    }
    const scenes = [...project.scenes];
    const replaced: string[] = [];
    parts.forEach((seg, i) => {
      const duration = Math.max(3, Math.ceil(seg.duration));
      const voiceKey = keys[i]!;
      if (i < scenes.length) {
        const old = scenes[i]!.voiceKey;
        if (old) replaced.push(old);
        scenes[i] = { ...scenes[i]!, voiceKey, duration };
      } else {
        scenes.push({ ...newScene(scenes, duration), voiceKey });
      }
    });
    patch({ scenes });
    for (const k of replaced) void storyDb.deleteAsset(userId, k);
    setSel(0);
    engine.seek(0);
    return parts.length;
  }

  const size = outputSize(project.aspect, project.resolution);
  return (
    <div className="min-h-screen bg-background pb-28 sm:pb-10">
      <AppNav />
      <div className="mx-auto max-w-[1500px] px-3 py-4 sm:px-4">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/story"
            className="rounded-full p-2 text-muted-foreground hover:bg-secondary"
            aria-label="Kembali"
          >
            <ChevronLeft className="size-5" />
          </Link>
          <Input
            value={project.title}
            onChange={(e) => patch({ title: e.target.value.slice(0, 80) })}
            className="h-9 max-w-md flex-1 text-base font-semibold"
            aria-label="Judul film"
          />
          <span className="text-xs text-muted-foreground">
            {project.generatedBy ? `Storyboard: ${project.generatedBy}` : "Draf tanpa AI"}
          </span>
        </div>

        <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,1fr)_400px]">
          <div className="min-w-0 space-y-4">
            <div className="grid place-items-center rounded-2xl border bg-black/90 p-2">
              {engine.error ? (
                <p className="p-10 text-center text-sm text-destructive">{engine.error}</p>
              ) : (
                <canvas
                  ref={canvas}
                  style={{ aspectRatio: `${size.width} / ${size.height}` }}
                  className="h-auto max-h-[64vh] w-auto max-w-full rounded-lg"
                />
              )}
            </div>
            {engine.warnings.map((w) => (
              <p key={w} className="text-xs text-amber-500">
                {w}
              </p>
            ))}
            <div className="flex items-center gap-3">
              <Button
                size="icon"
                onClick={() => (engine.playing ? engine.pause() : void engine.play())}
                disabled={!engine.ready}
                aria-label={engine.playing ? "Jeda" : "Putar"}
              >
                {engine.playing ? <Pause /> : <Play />}
              </Button>
              <Slider
                value={[engine.time]}
                max={Math.max(0.1, total)}
                step={0.05}
                onValueChange={([v]) => {
                  engine.pause();
                  engine.seek(v ?? 0);
                }}
                className="flex-1"
                aria-label="Posisi waktu"
              />
              <span className="w-24 text-right font-mono text-xs tabular-nums text-muted-foreground">
                {fmtTime(engine.time)} / {fmtTime(total)}
              </span>
            </div>

            {/* Timeline */}
            <div className="rounded-2xl border bg-card p-3">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold">Timeline · {project.scenes.length} adegan</p>
                <div className="flex flex-wrap justify-end gap-2">
                  <NarrationImport
                    sceneCount={project.scenes.length}
                    voicedCount={project.scenes.filter((s) => s.voiceKey).length}
                    onImport={importNarration}
                  />
                  <Button size="sm" variant="outline" onClick={addScene}>
                    <Plus /> Adegan
                  </Button>
                </div>
              </div>
              <div className="mt-3 flex gap-2 overflow-x-auto pb-2">
                {project.scenes.map((s, i) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => select(i)}
                    style={{ minWidth: `${Math.max(110, s.duration * 22)}px` }}
                    className={cn(
                      "shrink-0 rounded-xl border p-2 text-left transition-colors",
                      i === sel ? "border-primary bg-primary/10" : "hover:border-primary/40",
                    )}
                  >
                    <p className="font-mono text-[10px] text-muted-foreground">
                      #{i + 1} · {s.duration}s ·{" "}
                      {CAMERAS.find((c) => c.id === s.camera)?.label.split(" ")[0]}
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-xs font-medium">{s.title}</p>
                  </button>
                ))}
              </div>
            </div>

            <ProjectSettings project={project} patch={patch} userId={userId} engine={engine} />
          </div>

          {scene ? (
            <SceneInspector
              key={scene.id}
              index={sel}
              count={project.scenes.length}
              scene={scene}
              project={project}
              userId={userId}
              allCharacters={characters.data ?? []}
              nameOf={nameOf}
              onChange={(s) => patchScene(sel, s)}
              onAddCast={(cid) =>
                !project.characterIds.includes(cid) &&
                patch({ characterIds: [...project.characterIds, cid] })
              }
              onMove={(d) => move(sel, d)}
              onDuplicate={() => duplicate(sel)}
              onRemove={() => remove(sel)}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}

type Engine = ReturnType<typeof useStoryPlayer>;

function Section({
  title,
  children,
  open = true,
}: {
  title: string;
  children: React.ReactNode;
  open?: boolean;
}) {
  return (
    <details open={open} className="group rounded-2xl border bg-card">
      <summary className="cursor-pointer list-none px-4 py-3 text-sm font-semibold marker:hidden">
        {title}
      </summary>
      <div className="grid gap-3 border-t px-4 py-4">{children}</div>
    </details>
  );
}

function SceneInspector(props: {
  index: number;
  count: number;
  scene: Scene;
  project: StoryProject;
  userId: string;
  allCharacters: { id: string; name: string }[];
  nameOf: (id: string) => string;
  onChange: (s: Partial<Scene>) => void;
  onAddCast: (id: string) => void;
  onMove: (d: -1 | 1) => void;
  onDuplicate: () => void;
  onRemove: () => void;
}) {
  const { scene, onChange, project } = props;
  const env = scene.environment;
  const models = useStoryModels();
  const regen = useServerFn(regenerateSceneFn);
  const [model, setModel] = useState<ModelId>("gemini");
  const [instruction, setInstruction] = useState("");
  const [busy, setBusy] = useState(false);
  const speakers = [
    { id: "narrator", label: "Narator" },
    ...project.characterIds.map((id) => ({ id, label: props.nameOf(id) })),
  ];

  async function regenerate() {
    setBusy(true);
    try {
      const names = project.characterIds.map(props.nameOf);
      const named = {
        ...scene,
        actors: scene.actors.map((a) => ({ ...a, name: props.nameOf(a.characterId) })),
        lines: scene.lines.map((l) => ({
          ...l,
          speaker: l.speaker === "narrator" ? "narrator" : props.nameOf(l.speaker),
        })),
      };
      const res = await regen({
        data: { model, story: project.story, scene: named, names, instruction },
      });
      const idOf = (n: string) =>
        project.characterIds.find((id) => props.nameOf(id).toLowerCase() === n.toLowerCase());
      const actors = res.scene.actors
        .map((a) => ({ ...a, characterId: idOf(a.characterId) ?? "" }))
        .filter((a) => a.characterId);
      const lines = res.scene.lines.map((l) => ({
        ...l,
        speaker: l.speaker === "narrator" ? "narrator" : (idOf(l.speaker) ?? "narrator"),
      }));
      onChange({ ...res.scene, id: scene.id, voiceKey: scene.voiceKey, actors, lines });
      toast.success(`Adegan ditulis ulang oleh ${res.model}.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal");
    } finally {
      setBusy(false);
    }
  }

  const setActor = (i: number, a: Partial<Actor>) =>
    onChange({ actors: scene.actors.map((x, k) => (k === i ? { ...x, ...a } : x)) });
  return (
    <aside className="space-y-3">
      <div className="flex items-center gap-1">
        <p className="mr-auto text-sm font-semibold">
          Adegan {props.index + 1} dari {props.count}
        </p>
        <Button
          size="icon"
          variant="ghost"
          onClick={() => props.onMove(-1)}
          disabled={props.index === 0}
          aria-label="Pindah ke kiri"
        >
          <ArrowLeft />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          onClick={() => props.onMove(1)}
          disabled={props.index === props.count - 1}
          aria-label="Pindah ke kanan"
        >
          <ArrowRight />
        </Button>
        <Button size="icon" variant="ghost" onClick={props.onDuplicate} aria-label="Duplikat">
          <Copy />
        </Button>
        <Button size="icon" variant="ghost" onClick={props.onRemove} aria-label="Hapus adegan">
          <Trash2 />
        </Button>
      </div>

      <Section title="Adegan & kamera">
        <Field label="Judul">
          <Input
            value={scene.title}
            onChange={(e) => onChange({ title: e.target.value.slice(0, 80) })}
          />
        </Field>
        <Field label={`Durasi: ${scene.duration} detik`}>
          <Slider
            value={[scene.duration]}
            min={2}
            max={Math.max(15, Math.ceil(scene.duration))}
            step={0.5}
            onValueChange={([v]) => onChange({ duration: v ?? 5 })}
          />
        </Field>
        <Field label="Gerak kamera">
          <Pick
            value={scene.camera}
            onChange={(camera) => onChange({ camera })}
            options={CAMERAS}
          />
        </Field>
      </Section>

      <Section title="Dialog & subtitle">
        {scene.lines.map((l, i) => (
          <div key={i} className="grid gap-2 rounded-xl border p-2">
            <div className="flex gap-2">
              <Pick
                value={l.speaker}
                onChange={(speaker) =>
                  onChange({ lines: scene.lines.map((x, k) => (k === i ? { ...x, speaker } : x)) })
                }
                options={speakers}
              />
              <Button
                size="icon"
                variant="ghost"
                onClick={() => onChange({ lines: scene.lines.filter((_, k) => k !== i) })}
                aria-label="Hapus baris"
              >
                <X />
              </Button>
            </div>
            <Textarea
              rows={2}
              value={l.text}
              maxLength={240}
              onChange={(e) =>
                onChange({
                  lines: scene.lines.map((x, k) => (k === i ? { ...x, text: e.target.value } : x)),
                })
              }
            />
          </div>
        ))}
        <Button
          size="sm"
          variant="outline"
          onClick={() => onChange({ lines: [...scene.lines, { speaker: "narrator", text: "" }] })}
        >
          <Plus /> Baris dialog
        </Button>
        <p className="text-xs text-muted-foreground">
          Waktu subtitle dibagi otomatis menurut panjang kalimat. Mulut tokoh bergerak saat
          dialognya tampil.
        </p>
      </Section>

      <Section title="Tokoh di adegan">
        {scene.actors.map((a, i) => (
          <div key={i} className="grid gap-2 rounded-xl border p-2">
            <div className="flex gap-2">
              <Pick
                value={a.characterId}
                onChange={(characterId) => {
                  props.onAddCast(characterId);
                  setActor(i, { characterId });
                }}
                options={props.allCharacters.map((c) => ({ id: c.id, label: c.name }))}
              />
              <Button
                size="icon"
                variant="ghost"
                onClick={() => onChange({ actors: scene.actors.filter((_, k) => k !== i) })}
                aria-label="Keluarkan tokoh"
              >
                <X />
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Gerakan">
                <Pick
                  value={a.action}
                  onChange={(action) => setActor(i, { action })}
                  options={ACTIONS}
                />
              </Field>
              <Field label="Ekspresi">
                <Pick
                  value={a.expression}
                  onChange={(expression) => setActor(i, { expression })}
                  options={EXPRESSIONS}
                />
              </Field>
              <Field label="Dari">
                <Pick value={a.from} onChange={(from) => setActor(i, { from })} options={MARKS} />
              </Field>
              <Field label="Ke">
                <Pick value={a.to} onChange={(to) => setActor(i, { to })} options={MARKS} />
              </Field>
            </div>
          </div>
        ))}
        {scene.actors.length < 4 && props.allCharacters.length ? (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              const c =
                props.allCharacters.find(
                  (x) => !scene.actors.some((a) => a.characterId === x.id),
                ) ?? props.allCharacters[0]!;
              props.onAddCast(c.id);
              onChange({
                actors: [
                  ...scene.actors,
                  {
                    characterId: c.id,
                    action: "idle",
                    expression: "neutral",
                    from: "right",
                    to: "right",
                  },
                ],
              });
            }}
          >
            <Plus /> Tokoh
          </Button>
        ) : null}
        {!props.allCharacters.length ? (
          <p className="text-xs text-muted-foreground">
            Belum ada karakter. Buat di{" "}
            <Link to="/characters" className="text-primary underline">
              My Characters
            </Link>
            .
          </p>
        ) : null}
      </Section>

      <Section title="Lokasi, waktu & cuaca" open={false}>
        <Field label="Lingkungan">
          <Pick
            value={env.kind}
            onChange={(kind) => onChange({ environment: { ...env, kind } })}
            options={ENV_KINDS}
          />
        </Field>
        <Field label="Deskripsi lokasi (untuk kustom)">
          <Input
            value={env.description}
            maxLength={300}
            onChange={(e) => onChange({ environment: { ...env, description: e.target.value } })}
            placeholder="mis. gang sempit dekat pasar"
          />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Waktu">
            <Pick
              value={env.time}
              onChange={(time) => onChange({ environment: { ...env, time } })}
              options={TIMES}
            />
          </Field>
          <Field label="Cuaca">
            <Pick
              value={env.weather}
              onChange={(weather) => onChange({ environment: { ...env, weather } })}
              options={WEATHERS}
            />
          </Field>
        </div>
        <div>
          <p className="text-xs font-medium text-muted-foreground">Properti</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {PROPS.map((p) => (
              <Chip
                key={p.id}
                active={env.props.includes(p.id)}
                onClick={() =>
                  onChange({
                    environment: {
                      ...env,
                      props: env.props.includes(p.id)
                        ? env.props.filter((x) => x !== p.id)
                        : [...env.props, p.id],
                    },
                  })
                }
              >
                {p.label}
              </Chip>
            ))}
          </div>
        </div>
        {env.kind === "custom" ? (
          <p className="text-xs text-muted-foreground">
            Lokasi kustom memakai set terdekat dari deskripsi (desa, perumahan, gang, garasi, sawah,
            atau tempat umum).
          </p>
        ) : null}
      </Section>

      <Section title="Suara adegan" open={false}>
        <div className="flex flex-wrap gap-1.5">
          {SFX.map((s) => (
            <Chip
              key={s.id}
              active={scene.sfx.includes(s.id)}
              onClick={() =>
                onChange({
                  sfx: scene.sfx.includes(s.id)
                    ? scene.sfx.filter((x) => x !== s.id)
                    : [...scene.sfx, s.id],
                })
              }
            >
              {s.label}
            </Chip>
          ))}
        </div>
        <VoiceTrack
          scene={scene}
          userId={props.userId}
          onChange={(voiceKey) => onChange({ voiceKey })}
        />
      </Section>

      <Section title="Buat ulang adegan dengan AI" open={false}>
        <Field label="Model">
          <Pick
            value={model}
            onChange={setModel}
            options={(models.data?.models ?? [])
              .filter((m) => m.allowed)
              .map((m) => ({ id: m.id, label: m.name }))}
          />
        </Field>
        <Field label="Arahan (opsional)">
          <Input
            value={instruction}
            maxLength={500}
            onChange={(e) => setInstruction(e.target.value)}
            placeholder="mis. buat lebih tegang, hujan deras"
          />
        </Field>
        <Button onClick={regenerate} disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : <RefreshCw />} Buat ulang
          {models.data ? ` · ${models.data.cost} kredit` : ""}
        </Button>
      </Section>
    </aside>
  );
}

function NarrationImport({
  sceneCount,
  voicedCount,
  onImport,
}: {
  sceneCount: number;
  voicedCount: number;
  onImport: (file: File, minSilenceMs: number) => Promise<number>;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [gap, setGap] = useState(500);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  async function run(file: File) {
    setBusy(true);
    setError(null);
    try {
      const n = await onImport(file, gap);
      toast.success(
        `Berhasil memotong ${n} bagian narasi dan mencocokkannya ke storyboard adegan!`,
      );
      setOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Audio gagal dipotong.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        <AudioLines /> Import Narasi Panjang (Auto-Split)
      </Button>
      <Dialog open={open} onOpenChange={(o) => !busy && setOpen(o)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>🎙️ Import narasi panjang</DialogTitle>
            <DialogDescription>
              Unggah satu rekaman narasi atau percakapan. Xynn memotongnya di setiap jeda hening,
              lalu memasang potongan ke Adegan 1, 2, 3, dan seterusnya. Durasi adegan ikut
              menyesuaikan, dan adegan baru dibuat kalau potongannya lebih banyak. Semua diproses di
              browser ini.
            </DialogDescription>
          </DialogHeader>
          {busy ? (
            <div className="flex items-center gap-3 rounded-xl border p-4 text-sm">
              <Loader2 className="size-5 shrink-0 animate-spin text-primary" />
              Menganalisis gelombang suara & memotong jeda percakapan...
            </div>
          ) : (
            <div className="grid gap-3">
              <Field label={`Jeda minimal untuk memotong: ${(gap / 1000).toFixed(1)} detik`}>
                <Slider
                  value={[gap]}
                  min={300}
                  max={1500}
                  step={50}
                  onValueChange={([v]) => setGap(v ?? 500)}
                />
              </Field>
              <p className="text-xs text-muted-foreground">
                Terlalu banyak potongan? Naikkan jedanya. Terlalu sedikit? Turunkan.
              </p>
              {voicedCount ? (
                <p className="text-xs text-amber-500">
                  {voicedCount} dari {sceneCount} adegan sudah punya suara. Suara adegan yang
                  mendapat potongan baru akan diganti.
                </p>
              ) : null}
              {error ? <p className="text-xs text-destructive">{error}</p> : null}
            </div>
          )}
          <DialogFooter>
            <Button onClick={() => fileRef.current?.click()} disabled={busy}>
              <Upload /> Pilih file audio
            </Button>
          </DialogFooter>
          <input
            ref={fileRef}
            type="file"
            accept="audio/mp3,audio/mpeg,audio/wav,audio/x-wav,audio/m4a,audio/x-m4a,audio/mp4,audio/aac,audio/*"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void run(f);
            }}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

function VoiceTrack({
  scene,
  userId,
  onChange,
}: {
  scene: Scene;
  userId: string;
  onChange: (key: string | undefined) => void;
}) {
  const [rec, setRec] = useState<MediaRecorder | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  async function save(blob: Blob, name: string) {
    const key = `voice_${scene.id}_${Date.now()}`;
    await storyDb.putAsset(userId, { key, name, type: blob.type, blob, createdAt: Date.now() });
    if (scene.voiceKey) void storyDb.deleteAsset(userId, scene.voiceKey);
    onChange(key);
    toast.success("Suara adegan tersimpan.");
  }
  async function start() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      r.ondataavailable = (e) => chunks.push(e.data);
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        void save(new Blob(chunks, { type: r.mimeType }), "rekaman");
        setRec(null);
      };
      r.start();
      setRec(r);
    } catch {
      toast.error("Mikrofon tidak bisa dipakai. Izinkan akses mikrofon di browser.");
    }
  }
  return (
    <div className="grid gap-2 rounded-xl border p-3">
      <p className="text-xs font-medium">Suara narasi / dialog adegan ini</p>
      <p className="text-xs text-muted-foreground">
        Rekam atau unggah suaramu; diputar mulai awal adegan. Xynn belum punya pengisi suara AI,
        jadi tanpa rekaman film hanya memakai subtitle.
      </p>
      <div className="flex flex-wrap gap-2">
        {rec ? (
          <Button size="sm" variant="destructive" onClick={() => rec.stop()}>
            <Square /> Stop rekam
          </Button>
        ) : (
          <Button size="sm" variant="outline" onClick={start}>
            <Mic /> Rekam
          </Button>
        )}
        <Button size="sm" variant="outline" onClick={() => fileRef.current?.click()}>
          <Upload /> Unggah audio
        </Button>
        {scene.voiceKey ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              void storyDb.deleteAsset(userId, scene.voiceKey!);
              onChange(undefined);
            }}
          >
            <Trash2 /> Hapus suara
          </Button>
        ) : null}
      </div>
      {scene.voiceKey ? <p className="text-xs text-primary">Ada suara untuk adegan ini.</p> : null}
      <input
        ref={fileRef}
        type="file"
        accept="audio/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void save(f, f.name);
          e.target.value = "";
        }}
      />
    </div>
  );
}

function ProjectSettings({
  project,
  patch,
  userId,
  engine,
}: {
  project: StoryProject;
  patch: (p: Partial<StoryProject>) => void;
  userId: string;
  engine: Engine;
}) {
  const musicRef = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [result, setResult] = useState<{
    url: string;
    mp4: boolean;
    ext: string;
    size: number;
  } | null>(null);
  const abort = useRef<AbortController | null>(null);
  const size = outputSize(project.aspect, project.resolution);

  async function doExport() {
    if (result) URL.revokeObjectURL(result.url);
    setResult(null);
    setProgress(0);
    abort.current = new AbortController();
    try {
      const out = await engine.exportVideo(setProgress, abort.current.signal);
      setResult({
        url: URL.createObjectURL(out.blob),
        mp4: out.mp4,
        ext: out.ext,
        size: out.blob.size,
      });
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError"))
        toast.error(e instanceof Error ? e.message : "Export gagal.");
    } finally {
      setProgress(null);
    }
  }
  const file = `${
    project.title
      .replace(/[^\w\- ]+/g, "")
      .trim()
      .replace(/\s+/g, "-") || "film"
  }-${project.aspect.replace(":", "x")}-${project.resolution}p`;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="grid gap-3 rounded-2xl border bg-card p-4">
        <p className="text-sm font-semibold">Musik & audio</p>
        <Field label="Musik latar">
          <Pick value={project.music} onChange={(music) => patch({ music })} options={MUSIC} />
        </Field>
        {project.music === "upload" ? (
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => musicRef.current?.click()}>
              <Upload /> {project.musicKey ? "Ganti file musik" : "Pilih file musik"}
            </Button>
            {project.musicKey ? (
              <span className="text-xs text-primary">File musik tersimpan</span>
            ) : (
              <span className="text-xs text-muted-foreground">Belum ada file</span>
            )}
            <input
              ref={musicRef}
              type="file"
              accept="audio/*"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                const key = `music_${project.id}_${Date.now()}`;
                await storyDb.putAsset(userId, {
                  key,
                  name: f.name,
                  type: f.type,
                  blob: f,
                  createdAt: Date.now(),
                });
                if (project.musicKey) void storyDb.deleteAsset(userId, project.musicKey);
                patch({ musicKey: key });
              }}
            />
          </div>
        ) : null}
        <Field label={`Volume musik ${Math.round(project.musicVolume * 100)}%`}>
          <Slider
            value={[project.musicVolume]}
            max={1}
            step={0.05}
            onValueChange={([v]) => patch({ musicVolume: v ?? 0.5 })}
          />
        </Field>
        <Field label={`Volume efek suara ${Math.round(project.sfxVolume * 100)}%`}>
          <Slider
            value={[project.sfxVolume]}
            max={1}
            step={0.05}
            onValueChange={([v]) => patch({ sfxVolume: v ?? 0.8 })}
          />
        </Field>
        <label className="flex items-center justify-between text-sm">
          Subtitle di video{" "}
          <Switch
            checked={project.subtitles}
            onCheckedChange={(subtitles) => patch({ subtitles })}
          />
        </label>
      </div>

      <div className="grid content-start gap-3 rounded-2xl border bg-card p-4">
        <p className="text-sm font-semibold">Export video</p>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Format">
            <Pick
              value={project.aspect}
              onChange={(aspect) => patch({ aspect })}
              options={ASPECTS}
              disabled={progress !== null}
            />
          </Field>
          <Field label="Resolusi">
            <Pick
              value={String(project.resolution) as "720" | "1080"}
              onChange={(r) => patch({ resolution: Number(r) as 720 | 1080 })}
              options={[
                { id: "720", label: "720p" },
                { id: "1080", label: "1080p" },
              ]}
              disabled={progress !== null}
            />
          </Field>
        </div>
        <p className="text-xs text-muted-foreground">
          {size.width}×{size.height}. Video direkam langsung di browser sambil film diputar (
          {fmtTime(projectDuration(project))}), jadi biarkan layar tetap terbuka. 1080p butuh
          HP/laptop yang kuat; kalau patah-patah, pakai 720p. MP4 dibuat jika browser mendukung
          (Chrome & Safari terbaru); selain itu hasilnya WebM.
        </p>
        {progress !== null ? (
          <div className="grid gap-2">
            <div className="h-2 overflow-hidden rounded-full bg-secondary">
              <div
                className="h-full bg-primary transition-[width]"
                style={{ width: `${Math.round(progress * 100)}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              Merekam… {Math.round(progress * 100)}%{" "}
              <Button size="sm" variant="ghost" onClick={() => abort.current?.abort()}>
                Batal
              </Button>
            </div>
          </div>
        ) : (
          <Button onClick={doExport} disabled={!engine.ready}>
            <Download /> Export video
          </Button>
        )}
        {result ? (
          <div className="grid gap-2 rounded-xl border border-primary/40 p-3 text-sm">
            <p>
              Video siap · {(result.size / 1024 / 1024).toFixed(1)} MB · {result.ext.toUpperCase()}
            </p>
            {!result.mp4 ? (
              <p className="text-xs text-amber-500">
                Browser ini tidak bisa membuat MP4, jadi hasilnya WebM. Buka di Chrome atau Safari
                terbaru untuk MP4.
              </p>
            ) : null}
            <Button asChild>
              <a href={result.url} download={`${file}.${result.ext}`}>
                <Download /> Unduh {result.ext.toUpperCase()}
              </a>
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
