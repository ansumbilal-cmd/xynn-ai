import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { useMe } from "@/components/xynn/data";
import { storyModelsFn } from "@/lib/story.functions";
import { storyDb } from "@/lib/story/db";
import type { DraftCharacter, Storyboard } from "@/lib/story/storyboard";
import { uid, type Character, type StoryProject } from "@/lib/story/types";
import { cn } from "@/lib/utils";

export function useUserId(): string | null {
  return useMe().data?.id ?? null;
}

export function useCharacters() {
  const u = useUserId();
  return useQuery({
    queryKey: ["story-characters", u],
    enabled: !!u,
    queryFn: () => storyDb.listCharacters(u!),
  });
}
export function useProjects() {
  const u = useUserId();
  return useQuery({
    queryKey: ["story-projects", u],
    enabled: !!u,
    queryFn: () => storyDb.listProjects(u!),
  });
}
export function useInvalidateStory() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ["story-characters"] });
    void qc.invalidateQueries({ queryKey: ["story-projects"] });
  };
}

export function useStoryModels() {
  const fn = useServerFn(storyModelsFn);
  return useQuery({ queryKey: ["story-models"], queryFn: () => fn(), staleTime: 60_000 });
}

export function toCharacter(d: DraftCharacter, id = uid("ch_")): Character {
  const now = Date.now();
  return { ...d, id, createdAt: now, updatedAt: now };
}

/** Turn a storyboard (characters referenced by name) into a project; saved characters with the same name
 * are reused so a character keeps one identity across projects. */
export async function projectFromStoryboard(
  userId: string,
  sb: Storyboard,
  story: string,
  opts: { aspect: StoryProject["aspect"]; generatedBy: string },
): Promise<StoryProject> {
  const saved = await storyDb.listCharacters(userId);
  const byName = new Map<string, string>();
  for (const d of sb.characters) {
    const hit = saved.find((c) => c.name.toLowerCase() === d.name.toLowerCase());
    if (hit) byName.set(d.name.toLowerCase(), hit.id);
    else {
      const c = toCharacter(d);
      await storyDb.saveCharacter(userId, c);
      byName.set(d.name.toLowerCase(), c.id);
    }
  }
  const idOf = (n: string) => byName.get(n.toLowerCase()) ?? n;
  const scenes = sb.scenes.map((s) => ({
    ...s,
    actors: s.actors.map((a) => ({ ...a, characterId: idOf(a.characterId) })),
    lines: s.lines.map((l) => ({
      ...l,
      speaker: l.speaker === "narrator" ? "narrator" : idOf(l.speaker),
    })),
  }));
  const now = Date.now();
  const p: StoryProject = {
    id: uid("sp_"),
    title: sb.title,
    story,
    logline: sb.logline,
    aspect: opts.aspect,
    resolution: 720,
    characterIds: [...new Set(byName.values())],
    scenes,
    music: sb.music,
    musicVolume: 0.5,
    sfxVolume: 0.8,
    subtitles: true,
    generatedBy: opts.generatedBy,
    createdAt: now,
    updatedAt: now,
  };
  await storyDb.saveProject(userId, p);
  return p;
}

export function Field({
  label,
  children,
  className,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={cn("grid gap-1 text-sm", className)}>
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

export function Pick<T extends string>({
  value,
  onChange,
  options,
  className,
  disabled,
}: {
  value: T;
  onChange: (v: T) => void;
  options: readonly { id: T; label: string }[];
  className?: string;
  disabled?: boolean;
}) {
  return (
    <select
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value as T)}
      className={cn(
        "h-9 w-full rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
        className,
      )}
    >
      {options.map((o) => (
        <option key={o.id} value={o.id}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
        active
          ? "border-primary bg-primary/15 text-foreground"
          : "text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

/** Shrink a picture to a JPEG data URL (for the AI and for the saved reference thumbnail). */
export async function shrinkImage(file: File, max: number, quality = 0.85): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("Gambar tidak bisa dibuka."));
      i.src = url;
    });
    const k = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * k);
    c.height = Math.round(img.height * k);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", quality);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function fmtTime(s: number): string {
  const m = Math.floor(s / 60);
  const r = Math.floor(s % 60);
  return `${m}:${String(r).padStart(2, "0")}`;
}

/** True once the component has mounted in the browser (WebGL, IndexedDB and audio are browser-only). */
export function useMounted() {
  const [m, setM] = useState(false);
  useEffect(() => setM(true), []);
  return m;
}

export function useLatest<T>(v: T) {
  const r = useRef(v);
  r.current = v;
  return r;
}
