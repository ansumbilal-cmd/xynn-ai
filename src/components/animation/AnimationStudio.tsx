import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Orbit, Pause, Play, MonitorPlay, Film } from "lucide-react";
import { motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DEFAULT_SCENE_SPEC,
  normalizeSceneSpec,
  problemRanges,
  type Range,
  type SceneSpec,
} from "@/lib/sceneSpec";
import {
  Mp4Renderer,
  checkSupport,
  type Progress,
  type RenderOutput,
  type Snapshot,
} from "@/lib/render/mp4";
import { recordWebm } from "@/lib/render/webm";
import { buildSheet, buildSheets, type ContactSheet } from "@/lib/review/contactSheet";
import type { SheetReview } from "@/lib/review/prompts";
import { fixSceneFn, reviewSheetFn } from "@/lib/review/review.functions";
import { cn } from "@/lib/utils";
import { RenderPanel, formatTime, type ResultInfo } from "./RenderPanel";
import { ReviewPanel, type FixRound, type SheetStatus } from "./ReviewPanel";
import { ScenePreview } from "./ScenePreview";
import { SpecEditor } from "./SpecEditor";

const MAX_ROUNDS = 3;
const pretty = (s: SceneSpec) => {
  const { audioUrl: _a, ...rest } = s;
  return JSON.stringify(rest, null, 2);
};
const isAbort = (e: unknown) => e instanceof DOMException && e.name === "AbortError";
const message = (e: unknown, fallback: string) =>
  e instanceof Error && e.message ? e.message : fallback;
const countIssues = (m: Map<number, SheetReview>) =>
  [...m.values()].reduce((n, r) => n + r.issues.length, 0);

interface Best {
  round: number;
  issues: number;
  snapshot: Snapshot;
  reviews: Map<number, SheetReview>;
}

export default function AnimationStudio() {
  const queryClient = useQueryClient();
  const reviewFn = useServerFn(reviewSheetFn);
  const fixFn = useServerFn(fixSceneFn);

  const [spec, setSpec] = useState<SceneSpec>(DEFAULT_SCENE_SPEC);
  const [text, setText] = useState(() => pretty(DEFAULT_SCENE_SPEC));
  const [specError, setSpecError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [audio, setAudio] = useState<{ name: string; url: string } | null>(null);
  const [orbit, setOrbit] = useState(false);
  const [view, setView] = useState<"preview" | "result">("preview");

  const [support, setSupport] = useState<{ codec: string | null; reason: string | null }>({
    codec: null,
    reason: null,
  });
  const [busy, setBusy] = useState<null | "render" | "review" | "fix">(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [label, setLabel] = useState<string | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [result, setResult] = useState<ResultInfo | null>(null);
  const [autoReview, setAutoReview] = useState(true);

  const [sheets, setSheets] = useState<ContactSheet[]>([]);
  const [status, setStatus] = useState<Map<number, SheetStatus>>(new Map());
  const [reviews, setReviews] = useState<Map<number, SheetReview>>(new Map());
  const [rounds, setRounds] = useState<FixRound[]>([]);
  const [bestRound, setBestRound] = useState<number | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const renderer = useRef<Mp4Renderer | null>(null);
  const abort = useRef<AbortController | null>(null);
  const output = useRef<RenderOutput | null>(null);
  const best = useRef<Best | null>(null);
  const specRef = useRef(spec);
  specRef.current = spec;

  // ---- playhead: the preview's only time source; renderAt itself never reads a clock ----
  const [playing, setPlaying] = useState(false);
  const [shownTime, setShownTime] = useState(0);
  const play = useRef({ startWall: 0, startT: 0, t: 0, playing: false });
  const audioEl = useRef<HTMLAudioElement | null>(null);
  const length = spec.duration;
  const timeRef = useRef<() => number>(() => 0);
  timeRef.current = () => {
    const p = play.current;
    if (!p.playing) return p.t;
    const a = audioEl.current;
    let t =
      a && audio && !a.paused ? a.currentTime : p.startT + (performance.now() - p.startWall) / 1000;
    if (t >= length) {
      t = length;
      p.playing = false;
      p.t = length;
      a?.pause();
      setPlaying(false);
    }
    p.t = t;
    return t;
  };
  useEffect(() => {
    const id = setInterval(() => setShownTime(timeRef.current()), 120);
    return () => clearInterval(id);
  }, []);
  const seek = (t: number) => {
    const p = play.current;
    p.t = Math.max(0, Math.min(length, t));
    p.startT = p.t;
    p.startWall = performance.now();
    if (audioEl.current) audioEl.current.currentTime = p.t;
    setShownTime(p.t);
  };
  const toggle = () => {
    const p = play.current;
    if (p.playing) {
      p.playing = false;
      audioEl.current?.pause();
      setPlaying(false);
      return;
    }
    if (p.t >= length - 0.01) p.t = 0;
    p.startT = p.t;
    p.startWall = performance.now();
    p.playing = true;
    if (audioEl.current && audio) {
      audioEl.current.currentTime = p.t;
      void audioEl.current.play().catch(() => undefined);
    }
    setPlaying(true);
    setView("preview");
  };

  useEffect(() => {
    void checkSupport(spec.fps).then((s) =>
      setSupport({
        codec: s.codec ?? null,
        reason: s.ok ? null : (s.reason ?? "MP4 tidak didukung."),
      }),
    );
  }, [spec.fps]);

  // Clean up everything heavy when leaving the page.
  useEffect(
    () => () => {
      abort.current?.abort();
      renderer.current?.dispose();
      renderer.current = null;
    },
    [],
  );
  useEffect(() => () => (result ? URL.revokeObjectURL(result.url) : undefined), [result]);
  useEffect(() => () => (audio ? URL.revokeObjectURL(audio.url) : undefined), [audio]);

  const applySpec = (next: SceneSpec, nextWarnings: string[] = []) => {
    const withAudio = { ...next };
    if (audio) withAudio.audioUrl = audio.url;
    setSpec(withAudio);
    setWarnings(nextWarnings);
    setSpecError(null);
    seek(Math.min(play.current.t, withAudio.duration));
  };

  const onApply = () => {
    try {
      const { spec: next, warnings: w } = normalizeSceneSpec(JSON.parse(text));
      if (!audio && next.audioUrl?.startsWith("blob:")) delete next.audioUrl;
      applySpec(next, w);
      setText(pretty(next));
    } catch (e) {
      setSpecError(
        e instanceof SyntaxError
          ? `JSON tidak valid: ${e.message}`
          : message(e, "SceneSpec tidak valid."),
      );
    }
  };

  const onAudio = (file: File) => {
    const url = URL.createObjectURL(file);
    setAudio({ name: file.name, url });
    setSpec((s) => ({ ...s, audioUrl: url }));
  };
  const onClearAudio = () => {
    setAudio(null);
    setSpec((s) => {
      const { audioUrl: _a, ...rest } = s;
      return rest;
    });
  };

  const showOutput = useCallback((out: RenderOutput) => {
    output.current = out;
    setResult({
      url: URL.createObjectURL(out.blob),
      kind: "mp4",
      seconds: out.seconds,
      width: out.width,
      height: out.height,
      bytes: out.blob.size,
      note: out.audioNote,
    });
    setView("result");
  }, []);

  const getRenderer = () => (renderer.current ??= new Mp4Renderer());

  /** Sends sheets to Gemini one after another. Returns the merged reviews. */
  const reviewSheets = async (
    list: ContactSheet[],
    base: Map<number, SheetReview>,
    signal: AbortSignal,
  ) => {
    const merged = new Map(base);
    for (const s of list) merged.delete(s.index);
    setReviews(new Map(merged));
    setStatus((m) => {
      const n = new Map(m);
      for (const s of list) n.set(s.index, "waiting");
      return n;
    });
    for (const s of list) {
      if (signal.aborted) throw new DOMException("Dibatalkan", "AbortError");
      setStatus((m) => new Map(m).set(s.index, "checking"));
      try {
        const r = await reviewFn({
          data: { sheet: s.index, seconds: s.seconds, image: s.dataUrl },
        });
        const review: SheetReview = { sheet: r.sheet, ok: r.ok, issues: r.issues };
        merged.set(s.index, review);
        setReviews(new Map(merged));
        setStatus((m) => new Map(m).set(s.index, review.ok ? "ok" : "issues"));
      } catch (e) {
        setStatus((m) => new Map(m).set(s.index, "error"));
        throw e;
      } finally {
        void queryClient.invalidateQueries({ queryKey: ["credits"] });
      }
    }
    return merged;
  };

  const rememberBest = (round: number, merged: Map<number, SheetReview>) => {
    const issues = countIssues(merged);
    setRounds((r) => [...r.filter((x) => x.round !== round), { round, issues }]);
    const out = output.current;
    const snap = out ? renderer.current?.snapshot(out) : null;
    if (snap && (!best.current || issues < best.current.issues)) {
      best.current = { round, issues, snapshot: snap, reviews: new Map(merged) };
      setBestRound(round);
    }
    return issues;
  };

  const onRender = async () => {
    if (!support.codec) return;
    const ctrl = new AbortController();
    abort.current = ctrl;
    setBusy("render");
    setRenderError(null);
    setNote(null);
    setProgress(null);
    setLabel(null);
    try {
      const out = await getRenderer().renderFull(
        specRef.current,
        support.codec,
        setProgress,
        ctrl.signal,
      );
      showOutput(out);
      const list = buildSheets(out.thumbs);
      setSheets(list);
      setStatus(new Map(list.map((s) => [s.index, "waiting" as const])));
      setReviews(new Map());
      setRounds([]);
      setBestRound(null);
      best.current = null;
      if (autoReview && list.length) {
        setBusy("review");
        const merged = await reviewSheets(list, new Map(), ctrl.signal);
        rememberBest(0, merged);
      }
    } catch (e) {
      if (!isAbort(e)) setRenderError(message(e, "Render gagal."));
    } finally {
      setBusy(null);
      setProgress(null);
    }
  };

  const onReview = async () => {
    const ctrl = new AbortController();
    abort.current = ctrl;
    setBusy("review");
    setNote(null);
    try {
      const merged = await reviewSheets(sheets, new Map(), ctrl.signal);
      rememberBest(rounds.length ? rounds[rounds.length - 1]!.round : 0, merged);
    } catch (e) {
      if (!isAbort(e)) toast.error(message(e, "Review gagal."));
    } finally {
      setBusy(null);
    }
  };

  const onFix = async () => {
    if (!support.codec || !output.current) return;
    const ctrl = new AbortController();
    abort.current = ctrl;
    setBusy("fix");
    setNote(null);
    let current = new Map(reviews);
    let currentSheets = sheets;
    let round = rounds.filter((r) => r.round > 0).length;
    try {
      while (round < MAX_ROUNDS) {
        const issues = [...current.values()].flatMap((r) => r.issues);
        if (issues.length === 0) break;
        round += 1;
        const ranges: Range[] = problemRanges(
          issues.map((i) => i.t),
          output.current.seconds,
        );
        setLabel(`Putaran ${round}/${MAX_ROUNDS}: AI memperbaiki SceneSpec…`);
        const fixed = await fixFn({ data: { spec: specRef.current, issues, ranges } });
        void queryClient.invalidateQueries({ queryKey: ["credits"] });
        const next: SceneSpec = { ...fixed.spec };
        if (audio) next.audioUrl = audio.url;
        setSpec(next);
        specRef.current = next;
        setText(pretty(next));
        setWarnings(fixed.warnings);
        setLabel(
          `Putaran ${round}/${MAX_ROUNDS}: render ulang detik ${ranges.map(([a, b]) => `${a}–${b}`).join(", ")}`,
        );
        const out = await getRenderer().rerenderRanges(
          next,
          ranges,
          support.codec,
          setProgress,
          ctrl.signal,
        );
        showOutput(out);
        const touched = currentSheets.filter((s) =>
          s.seconds.some((sec) => ranges.some(([a, b]) => sec >= a && sec < b)),
        );
        const rebuilt = touched.map((s) => buildSheet(s.index, s.seconds, out.thumbs));
        currentSheets = currentSheets.map((s) => rebuilt.find((r) => r.index === s.index) ?? s);
        setSheets(currentSheets);
        setLabel(`Putaran ${round}/${MAX_ROUNDS}: review ulang ${rebuilt.length} sheet`);
        current = await reviewSheets(rebuilt, current, ctrl.signal);
        const left = rememberBest(round, current);
        if (left === 0) break;
      }
      const b = best.current;
      if (b && countIssues(current) > b.issues) {
        // The last round made things worse: go back to the best version.
        getRenderer().restore(b.snapshot);
        showOutput(b.snapshot.output);
        setSpec(b.snapshot.spec);
        specRef.current = b.snapshot.spec;
        setText(pretty(b.snapshot.spec));
        setSheets(buildSheets(b.snapshot.output.thumbs));
        setReviews(new Map(b.reviews));
        setStatus(
          new Map([...b.reviews.values()].map((r) => [r.sheet, r.ok ? "ok" : "issues"] as const)),
        );
      }
      const final = best.current;
      setNote(
        final
          ? final.issues === 0
            ? `Selesai: ${final.round === 0 ? "hasil awal" : `putaran ${final.round}`} lolos QA tanpa masalah.`
            : `Berhenti setelah ${round} putaran. Ditampilkan hasil terbaik (${final.round === 0 ? "awal" : `putaran ${final.round}`}, ${final.issues} masalah tersisa).`
          : null,
      );
    } catch (e) {
      if (!isAbort(e)) toast.error(message(e, "Perbaikan otomatis gagal."));
    } finally {
      setBusy(null);
      setLabel(null);
      setProgress(null);
    }
  };

  const onWebm = async () => {
    const ctrl = new AbortController();
    abort.current = ctrl;
    setBusy("render");
    setRenderError(null);
    setLabel("Merekam WebM secara real-time…");
    try {
      const { blob, seconds } = await recordWebm(specRef.current, setProgress, ctrl.signal);
      setResult({
        url: URL.createObjectURL(blob),
        kind: "webm",
        seconds,
        width: 1080,
        height: 1920,
        bytes: blob.size,
        note: "Fallback WebM: direkam real-time, bukan MP4 offline.",
      });
      setView("result");
    } catch (e) {
      if (!isAbort(e)) setRenderError(message(e, "Rekaman WebM gagal."));
    } finally {
      setBusy(null);
      setLabel(null);
      setProgress(null);
    }
  };

  const working = busy !== null;
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:items-start">
      <div className="space-y-3 lg:sticky lg:top-4">
        <div
          className="inline-flex rounded-full border bg-card p-1"
          role="tablist"
          aria-label="Tampilan"
        >
          {(
            [
              ["preview", "Preview live", MonitorPlay],
              ["result", "Hasil render", Film],
            ] as const
          ).map(([id, name, Icon]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={view === id}
              disabled={id === "result" && !result}
              onClick={() => setView(id)}
              className={cn(
                "inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-medium disabled:opacity-40",
                view === id ? "bg-primary text-primary-foreground" : "text-muted-foreground",
              )}
            >
              <Icon className="size-4" /> {name}
            </button>
          ))}
        </div>

        <motion.div
          layout
          className="relative mx-auto aspect-[9/16] w-full max-w-[calc(72dvh*9/16)] overflow-hidden rounded-2xl bg-neutral-900 shadow-float"
        >
          {view === "result" && result ? (
            <video
              key={result.url}
              src={result.url}
              controls
              playsInline
              className="size-full bg-black object-contain"
            />
          ) : (
            <ScenePreview spec={spec} timeRef={timeRef} orbit={orbit}>
              {/* UI overlay stays inside the top 15% of the canvas. */}
              <div className="absolute inset-x-0 top-0 flex max-h-[15%] items-start justify-between gap-2 p-2">
                <span className="rounded-full bg-black/55 px-2.5 py-1 font-mono text-xs text-white">
                  {formatTime(shownTime)} / {formatTime(length)}
                </span>
                <button
                  type="button"
                  onClick={() => setOrbit((o) => !o)}
                  aria-pressed={orbit}
                  className={cn(
                    "inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-xs font-semibold",
                    orbit ? "bg-primary text-primary-foreground" : "bg-black/55 text-white",
                  )}
                >
                  <Orbit className="size-4" /> Bebas Orbit {orbit ? "ON" : "OFF"}
                </button>
              </div>
            </ScenePreview>
          )}
        </motion.div>

        {view === "preview" ? (
          <div className="flex items-center gap-3">
            <Button
              size="icon"
              className="size-11 shrink-0 rounded-full"
              onClick={toggle}
              aria-label={playing ? "Jeda" : "Putar"}
            >
              {playing ? <Pause /> : <Play />}
            </Button>
            <input
              type="range"
              min={0}
              max={length}
              step={0.01}
              value={shownTime}
              onChange={(e) => seek(Number(e.target.value))}
              aria-label="Posisi waktu"
              className="h-11 min-w-0 flex-1 accent-primary"
            />
          </div>
        ) : null}
        {audio ? <audio ref={audioEl} src={audio.url} preload="auto" className="hidden" /> : null}
      </div>

      <div className="space-y-4">
        <RenderPanel
          busy={busy === "render" || busy === "fix"}
          progress={progress}
          label={label}
          onRender={() => void onRender()}
          onCancel={() => abort.current?.abort()}
          unsupported={support.reason}
          onWebm={() => void onWebm()}
          result={result}
          error={renderError}
          autoReview={autoReview}
          onAutoReview={setAutoReview}
        />
        <ReviewPanel
          sheets={sheets}
          status={status}
          reviews={reviews}
          busy={working}
          onReview={() => void onReview()}
          onFix={() => void onFix()}
          rounds={rounds}
          maxRounds={MAX_ROUNDS}
          bestRound={bestRound}
          note={note}
        />
        <SpecEditor
          text={text}
          onText={setText}
          onApply={onApply}
          onExample={() => {
            setText(pretty(DEFAULT_SCENE_SPEC));
            applySpec(DEFAULT_SCENE_SPEC);
          }}
          error={specError}
          warnings={warnings}
          audioName={audio?.name ?? null}
          onAudio={onAudio}
          onClearAudio={onClearAudio}
          disabled={working}
        />
      </div>
    </div>
  );
}
