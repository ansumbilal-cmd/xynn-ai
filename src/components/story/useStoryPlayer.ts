import { useCallback, useEffect, useRef, useState } from "react";
import { storyDb } from "@/lib/story/db";
import type { StoryAudio } from "@/lib/story/engine/audio";
import type { StoryPlayer } from "@/lib/story/engine/player";
import type { Character, StoryProject } from "@/lib/story/types";

/** Owns one StoryPlayer + StoryAudio for a canvas. Engine code loads only in the browser. */
export function useStoryPlayer(
  canvas: React.RefObject<HTMLCanvasElement | null>,
  project: StoryProject | null,
  characters: Character[] | undefined,
  userId: string | null,
  opts: { quality?: number; loop?: boolean } = {},
) {
  const player = useRef<StoryPlayer | null>(null);
  const audio = useRef<StoryAudio | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const timeRef = useRef(0);
  const busy = useRef(false);
  const getAsset = useCallback(
    async (key: string) => (userId ? (await storyDb.getAsset(userId, key))?.blob : undefined),
    [userId],
  );

  // Create the engine once
  useEffect(() => {
    let dead = false;
    void (async () => {
      try {
        const [{ StoryPlayer }, { StoryAudio }] = await Promise.all([
          import("@/lib/story/engine/player"),
          import("@/lib/story/engine/audio"),
        ]);
        if (dead || !canvas.current) return;
        const mobile = window.matchMedia("(max-width: 640px)").matches;
        player.current = new StoryPlayer(canvas.current, { shadowSize: mobile ? 1024 : 2048 });
        audio.current = new StoryAudio();
        setReady(true);
      } catch (e) {
        setError(
          e instanceof Error && /webgl|context/i.test(e.message)
            ? "Perangkat ini tidak mendukung WebGL, jadi 3D tidak bisa ditampilkan."
            : `Mesin 3D gagal dimulai: ${e instanceof Error ? e.message : "error"}`,
        );
      }
    })();
    return () => {
      dead = true;
      player.current?.dispose();
      audio.current?.close();
      player.current = null;
      audio.current = null;
    };
  }, [canvas]);

  // Sync characters + project
  useEffect(() => {
    const p = player.current;
    if (!ready || !p || !project || !characters) return;
    let dead = false;
    void (async () => {
      const used = characters.filter((c) =>
        project.scenes.some(
          (s) =>
            s.actors.some((a) => a.characterId === c.id) || s.lines.some((l) => l.speaker === c.id),
        ),
      );
      await p.setCharacters(used, getAsset);
      if (dead) return;
      p.setQuality(opts.quality ?? (window.matchMedia("(max-width: 640px)").matches ? 0.5 : 0.75));
      p.setProject(project);
      setWarnings([...p.warnings]);
      if (!busy.current) p.renderAt(Math.min(timeRef.current, Math.max(0, p.duration - 0.01)));
      await audio.current?.prepare(project, getAsset);
    })();
    return () => {
      dead = true;
    };
  }, [ready, project, characters, getAsset, opts.quality]);

  const pause = useCallback(() => {
    player.current?.stop();
    audio.current?.stop();
    setPlaying(false);
  }, []);

  const seek = useCallback((T: number) => {
    timeRef.current = T;
    setTime(T);
    if (!busy.current) player.current?.renderAt(T);
  }, []);

  const play = useCallback(
    async (from?: number) => {
      const p = player.current;
      const a = audio.current;
      if (!p || !a || !project) return;
      let T0 = from ?? timeRef.current;
      if (T0 >= p.duration - 0.05) T0 = 0;
      const clock = await a.start(project, T0);
      setPlaying(true);
      p.play(
        T0,
        clock,
        (T) => {
          timeRef.current = T;
          setTime(T);
        },
        () => {
          a.stop();
          if (opts.loop) void play(0);
          else setPlaying(false);
        },
      );
    },
    [project, opts.loop],
  );

  const exportVideo = useCallback(
    async (onProgress: (f: number) => void, signal: AbortSignal) => {
      const p = player.current;
      const a = audio.current;
      if (!p || !a || !project || !canvas.current) throw new Error("Mesin 3D belum siap.");
      pause();
      busy.current = true;
      try {
        await a.prepare(project, getAsset);
        const { exportVideo } = await import("@/lib/story/engine/exporter");
        return await exportVideo(p, a, canvas.current, project, onProgress, signal);
      } finally {
        busy.current = false;
        p.setQuality(
          opts.quality ?? (window.matchMedia("(max-width: 640px)").matches ? 0.5 : 0.75),
        );
        p.renderAt(timeRef.current);
      }
    },
    [project, canvas, pause, getAsset, opts.quality],
  );

  return {
    ready,
    error,
    warnings,
    playing,
    time,
    play,
    pause,
    seek,
    exportVideo,
    duration: player.current?.duration ?? 0,
    missingAudio: audio.current?.missing ?? [],
  };
}
