// Lunexa 2.2: the XYNN animation engine. It is not its own LLM: it is a staged pipeline
// (read skill → audio slices → test render sheet.1 → full render) that runs on the stable Gemini route
// in model-registry.ts (LUNEXA_ROUTE). Client-safe: the build server, the composer and the tests share it.

export interface NarrationSegment {
  index: number;
  start: number;
  end: number;
  duration: number;
}
export interface Narration {
  name: string;
  duration: number;
  segments: NarrationSegment[];
}

/** Slash commands that start the animation pipeline on any model. */
export const ANIMATION_COMMANDS = ["lunexa", "roblox", "sims", "garis-pustaka"] as const;
/** Commands a built-in skill covers (gemini-skills.ts); the rest need an installed SKILL.md. */
export const BUILTIN_ANIMATION_COMMANDS = new Set(["lunexa", "roblox"]);

/** `/roblox`, `/sims`, `/garis-pustaka`… named in the request (lower case, without the slash). */
export function slashCommands(request: string): string[] {
  const out = new Set<string>();
  for (const m of request.matchAll(/(^|[\s(])\/([a-z0-9][a-z0-9-]{1,40})(?![a-z0-9-])/gi))
    out.add((m[2] ?? "").toLowerCase());
  return [...out];
}

/** The animation commands in the request. */
export function animationCommands(request: string): string[] {
  const known = new Set<string>(ANIMATION_COMMANDS);
  return slashCommands(request).filter((c) => known.has(c));
}

/** Lunexa's pipeline runs when Lunexa is the chosen model, or when the request calls an animation skill. */
export function lunexaActive(modelId: string, request: string): boolean {
  return modelId === "lunexa" || animationCommands(request).length > 0;
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** Animation commands that neither a built-in skill nor an installed plugin skill covers. */
export function missingSkills(request: string, pluginNames: string[]): string[] {
  const installed = pluginNames.map(slug);
  return animationCommands(request).filter(
    (c) => !BUILTIN_ANIMATION_COMMANDS.has(c) && !installed.some((n) => n === c || n.includes(c)),
  );
}

// ---- Audio slices ------------------------------------------------------------------------------------

const fmt = (n: number) => n.toFixed(2);

/** Text the composer adds to an audio attachment after slicing it in the browser (Web Audio, local). */
export function narrationText(
  name: string,
  duration: number,
  segments: NarrationSegment[],
): string {
  const lines = segments.map(
    (s) => `Potongan ${s.index + 1}: ${fmt(s.start)}-${fmt(s.end)} dtk (${fmt(s.duration)} dtk)`,
  );
  return [
    `[LUNEXA NARASI: ${name} | ${fmt(duration)} dtk | ${segments.length} potongan | jeda hening >= 500 ms]`,
    ...lines,
    "[/LUNEXA NARASI]",
  ].join("\n");
}

/** Reads every sliced narration back out of the prompt. */
export function parseNarrations(prompt: string): Narration[] {
  const out: Narration[] = [];
  const re =
    /\[LUNEXA NARASI: ([^|\]]+)\| ([\d.]+) dtk \| (\d+) potongan[^\]]*\]\n([\s\S]*?)\[\/LUNEXA NARASI\]/g;
  for (const m of prompt.matchAll(re)) {
    const segments: NarrationSegment[] = [];
    for (const l of (m[4] ?? "").matchAll(
      /Potongan (\d+): ([\d.]+)-([\d.]+) dtk \(([\d.]+) dtk\)/g,
    ))
      segments.push({
        index: Number(l[1]) - 1,
        start: Number(l[2]),
        end: Number(l[3]),
        duration: Number(l[4]),
      });
    out.push({ name: (m[1] ?? "").trim(), duration: Number(m[2]), segments });
  }
  return out;
}

/** Is an audio file attached at all (sliced or not)? */
export function hasAudioAttachment(prompt: string): boolean {
  return /\[🎵 Audio: /.test(prompt);
}

/** Scene map for the model: one scene per audio slice, with its exact length. */
export function sceneMap(n: Narration): string {
  return n.segments
    .map(
      (s) =>
        `- Adegan ${s.index + 1}: audio ${fmt(s.start)}-${fmt(s.end)} dtk, durasi ${fmt(s.duration)} dtk`,
    )
    .join("\n");
}

// ---- Prompts -----------------------------------------------------------------------------------------

/** Step 1: the model reads the skill instructions and turns them into a checklist before any code. */
export const READ_SKILL_SYSTEM = `You are Lunexa 2.2, the XYNN animation engine. Step 1 of 4: READ THE SKILL.
Read every skill instruction below (built-in skills, installed SKILL.md files, the user's skill vault) and the request.
Write a short checklist (max 12 lines, in the user's language) of the concrete rules this video must follow:
visual style, characters and their look, environment, lighting, camera shots, subtitles, narration/audio, scene count and length, controls.
Where two skills disagree, the user's skill (vault) wins, then installed SKILL.md, then built-in skills.
Plain text only, no code.`;

export function readSkillUser(request: string, skills: string): string {
  return `=== REQUEST ===\n${request}\n\n=== SKILL INSTRUCTIONS ===\n${skills || "(no skill text: use the Lunexa engine rules)"}`;
}

/** The engine rules every Lunexa build gets, on top of the routed skills. */
export function lunexaSection(narrations: Narration[], checklist: string | null): string {
  const audio = narrations.length
    ? `Narration: the user attached audio that was sliced in the browser at silences >= 500 ms.
${narrations.map((n) => `${n.name} (${fmt(n.duration)} s):\n${sceneMap(n)}`).join("\n")}
Make exactly one scene per slice, in order, and make each scene last exactly its slice duration.
The preview passes the real audio in: \`const narr = await (window.xynnNarration ? window.xynnNarration() : null);\`
narr is null or { url, segments:[{index,start,end,duration}] }. When narr is set, play narr.url with one <audio> element,
and run each scene from segments[i].start to segments[i].end on audio.currentTime. When narr is null (published page, or the
audio was not kept), fall back to window.speechSynthesis with lang "id-ID" and keep the same scene durations.`
    : `Narration: no audio file is attached. Voice the dialogue with window.speechSynthesis, lang "id-ID", one voice pitch per character.
Still call \`await (window.xynnNarration ? window.xynnNarration() : null)\` once at start: when it returns { url, segments }, use that audio and its segments instead.
No ElevenLabs or other API key is needed or used.`;
  return `
=== LUNEXA 2.2 ENGINE (3D STORY & ANIMATION) ===
${checklist ? `Skill checklist from step 1 (follow it):\n${checklist.trim()}\n` : ""}
${audio}
Files, written in THIS ORDER so the first frames can be test-rendered while you write the rest:
1. index.html — 9:16 stage, subtitle layer, the control bar, and <script type="module" src="scene.js"></script> then <script type="module" src="story.js"></script>.
2. scene.js — renderer, full background set (sky, ground, buildings/props, never a plain white or empty screen), lights with shadows,
   every character rig, and its own render loop that already draws the opening shot (t=0..1 s) with characters idling, without story.js.
   Export the scene, camera, characters and a setFace(character, expression) helper; also set window.xynnScene = { scene, camera, renderer, characters }.
3. story.js — the timeline: scenes, camera moves, actions, dialogue, subtitles, audio, replay and export.
Characters: a Three.js rig of THREE.Group joints (hips, spine, neck/head, shoulders, elbows, hips, knees) so limbs swing from their pivots;
the face is a CanvasTexture (eyes, brows, mouth) redrawn per expression, mouth open/close while speaking, blinking.
Keep each character's config in one object so every scene shows the same character.
Subtitles: pop-up captions synced to the current scene/slice; draw them on the canvas (or composite) so the export contains them.
Timeline: one array of scenes {start, duration, camera, action, speaker, text}; motion and subtitles follow those durations.
Controls (required, visible buttons): [Putar Ulang] restarts the timeline and audio from 0 (also expose window.restartAnimation),
and [Export MP4] records the output canvas with MediaRecorder at canvas.captureStream(60), mixing the narration audio
(AudioContext + createMediaElementSource → MediaStreamDestination) into the stream; prefer "video/mp4" and fall back to "video/webm"
when the browser cannot record MP4, saying which format was saved. Note in the UI that speechSynthesis voices are not captured in the recording.
Run at 60 FPS with requestAnimationFrame; use the elapsed clock (or audio.currentTime) so timing stays right when frames drop.
=== END LUNEXA ===`;
}

// ---- Test render -------------------------------------------------------------------------------------

/** Files whose END marker has already streamed. */
export function completedFiles(buffer: string): { path: string; content: string }[] {
  const out: { path: string; content: string }[] = [];
  for (const m of buffer.matchAll(/=== FILE: ([^\n=]+?) ===\n([\s\S]*?)\n=== END FILE ===/g))
    out.push({ path: (m[1] ?? "").trim(), content: m[2] ?? "" });
  return out;
}

/** True when the stream has written enough to draw the first frames: index.html and scene.js complete. */
export function sheetReady(files: { path: string }[]): boolean {
  const paths = new Set(files.map((f) => f.path.replace(/^\.\//, "")));
  return paths.has("index.html") && [...paths].some((p) => /(^|\/)scene\.m?js$/.test(p));
}

/** Seconds of the preview clock captured for sheet.1. */
export const SHEET_TIMES = [0, 1] as const;
