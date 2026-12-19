// Story → storyboard: the prompt every model gets, the parser that turns any model's answer into a valid
// storyboard, and an offline draft used only when the user asks for one (never passed off as AI output).
import { z } from "zod";
import {
  ACTIONS,
  AGES,
  BUILDS,
  CAMERAS,
  ENV_KINDS,
  EXPRESSIONS,
  HAIRSTYLES,
  HEADWEAR,
  MARKS,
  MUSIC,
  OUTFITS,
  PROPS,
  SFX,
  TIMES,
  WEATHERS,
  uid,
  type Character,
  type MusicId,
  type Scene,
} from "./types";

const ids = <T extends readonly { id: string }[]>(list: T) => list.map((x) => x.id).join(" | ");
const pick = <T extends readonly { id: string }[]>(list: T, v: unknown, d: T[number]["id"]) =>
  (list.some((x) => x.id === v) ? v : d) as T[number]["id"];
const HEX = /^#[0-9a-f]{6}$/i;
const hex = (v: unknown, d: string) =>
  typeof v === "string" && HEX.test(v.trim()) ? v.trim().toLowerCase() : d;
const str = (v: unknown, max: number, d = "") =>
  typeof v === "string" ? v.trim().slice(0, max) : d;

/** Shape the model must answer with (also shown to the model). */
export const STORYBOARD_SPEC = `{
  "title": string,
  "logline": string,
  "music": ${ids(MUSIC.filter((m) => m.id !== "upload"))},
  "characters": [{
    "name": string, "description": string,
    "gender": "male" | "female", "age": ${ids(AGES)}, "build": ${ids(BUILDS)},
    "skin": "#rrggbb", "hair": "#rrggbb", "hairStyle": ${ids(HAIRSTYLES)},
    "outfit": ${ids(OUTFITS)}, "top": "#rrggbb", "bottom": "#rrggbb",
    "headwear": ${ids(HEADWEAR)}, "glasses": boolean, "mustache": boolean
  }],
  "scenes": [{
    "title": string,
    "environment": { "kind": ${ids(ENV_KINDS)}, "description": string, "time": ${ids(TIMES)}, "weather": ${ids(WEATHERS)}, "props": [${ids(PROPS)}] },
    "camera": ${ids(CAMERAS)},
    "duration": number (3-12 seconds),
    "actors": [{ "name": string (a character name), "action": ${ids(ACTIONS)}, "expression": ${ids(EXPRESSIONS)}, "from": ${ids(MARKS)}, "to": ${ids(MARKS)} }],
    "lines": [{ "speaker": string (a character name or "narrator"), "text": string }],
    "sfx": [${ids(SFX)}]
  }]
}`;

export function storyboardSystem(extra: string): string {
  return `You are the director of XYNN AI 3D Story Studio. You turn a short story into a storyboard for a stylized 3D cartoon short film set in Indonesia (village houses with tiled roofs, fences, gardens, alleys, rice fields), in the style of Indonesian animated story channels.

Rules:
- Answer with ONE JSON object only, no markdown fence, no commentary. Use exactly this shape and only these enum values:
${STORYBOARD_SPEC}
- 4 to 10 scenes, total 30-90 seconds. Each scene has 1-4 actors, all of them listed in "characters".
- Every character keeps the same name and look in every scene. Choose believable Indonesian clothing and skin/hair colours.
- Dialogue and narration in the same language as the story (usually Bahasa Indonesia), short, natural, max 140 characters per line.
- Vary the camera for cinematic rhythm: open with "wide", use "close-up" for emotional lines, "tracking" when someone walks or runs.
- "from"/"to" are stage marks; use different marks only when the actor walks or runs.
- Match time of day, weather and sound effects to the story.${extra ? `\n\n${extra}` : ""}`;
}

export function sceneSystem(extra: string): string {
  return `${storyboardSystem(extra)}

Now you rewrite ONE scene. Answer with ONE JSON object that is a single item of "scenes" (not the whole storyboard).`;
}

const Loose = z.record(z.string(), z.unknown());
// Model output is untrusted JSON: read loosely, then every field is validated below.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Raw = any;
const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);

/** Pull the first JSON object out of a model answer (tolerates fences and chatter). */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced?.[1] ?? text;
  const start = body.indexOf("{");
  if (start < 0) throw new Error("Model tidak mengirim JSON.");
  let depth = 0;
  let inStr = false;
  for (let i = start; i < body.length; i++) {
    const c = body[i];
    if (inStr) {
      if (c === "\\") i++;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return JSON.parse(body.slice(start, i + 1));
  }
  throw new Error("JSON dari model terpotong.");
}

export type DraftCharacter = Omit<Character, "id" | "createdAt" | "updatedAt">;

export interface Storyboard {
  title: string;
  logline: string;
  music: MusicId;
  characters: DraftCharacter[];
  /** Scenes whose actors/speakers refer to characters by NAME (resolved to ids by the browser). */
  scenes: Scene[];
}

const SKIN = ["#e8b98f", "#d9a477", "#c68b5e", "#a96f44", "#8a5634"];
const HAIR = ["#1d1714", "#2b211b", "#3a2a20", "#8c8a86"];
const TOPS = ["#2f6db3", "#c0392b", "#2e8b57", "#d4a017", "#7b4fa3", "#f2f2f2", "#8b5a2b"];

export function normalizeCharacter(raw: unknown, i = 0): DraftCharacter {
  const r = Loose.safeParse(raw).success ? (raw as Raw) : {};
  const name = str(r.name, 40) || `Tokoh ${i + 1}`;
  const desc = str(r.description, 300);
  const guessFemale = /^(bu|ibu|mbak|nenek|nek|siti|ani|rina|sri|dewi)\b/i.test(name);
  const gender =
    r.gender === "female" || r.gender === "male" ? r.gender : guessFemale ? "female" : "male";
  const age = pick(
    AGES,
    r.age,
    /^(pak|bu|ibu|bapak)\b/i.test(name)
      ? "adult"
      : /^(nek|kakek|mbah)/i.test(name)
        ? "elder"
        : "adult",
  );
  return {
    name,
    description: desc,
    gender,
    age,
    build: pick(BUILDS, r.build, "normal"),
    skin: hex(r.skin, SKIN[i % SKIN.length]!),
    hair: hex(r.hair, age === "elder" ? HAIR[3]! : HAIR[i % 3]!),
    hairStyle: pick(HAIRSTYLES, r.hairStyle, gender === "female" ? "long" : "short"),
    outfit: pick(OUTFITS, r.outfit, gender === "female" ? "kebaya" : "kemeja"),
    top: hex(r.top, TOPS[(i * 3) % TOPS.length]!),
    bottom: hex(r.bottom, gender === "female" ? "#6b3f2a" : "#3b3b46"),
    headwear: pick(HEADWEAR, r.headwear, "none"),
    glasses: r.glasses === true,
    mustache: r.mustache === true,
  };
}

export function normalizeScene(raw: unknown, i = 0, names: string[] = []): Scene {
  const r = Loose.safeParse(raw).success ? (raw as Raw) : {};
  const env = Loose.safeParse(r.environment).success ? (r.environment as Raw) : {};
  const known = (n: unknown) => {
    const s = str(n, 40);
    const hit = names.find((x) => x.toLowerCase() === s.toLowerCase());
    return hit ?? s;
  };
  const actors = arr(r.actors)
    .slice(0, 4)
    .map((a) => {
      const o = Loose.safeParse(a).success ? (a as Raw) : {};
      return {
        characterId: known(o.name ?? o.characterId),
        action: pick(ACTIONS, o.action, "idle"),
        expression: pick(EXPRESSIONS, o.expression, "neutral"),
        from: pick(MARKS, o.from, "center"),
        to: pick(MARKS, o.to ?? o.from, pick(MARKS, o.from, "center")),
      };
    })
    .filter((a) => a.characterId);
  const lines = arr(r.lines)
    .slice(0, 8)
    .map((l) => {
      const o = Loose.safeParse(l).success ? (l as Raw) : {};
      const sp = str(o.speaker, 40);
      return {
        speaker: !sp || /^narr|^narasi/i.test(sp) ? "narrator" : known(sp),
        text: str(o.text, 240),
      };
    })
    .filter((l) => l.text);
  const props = arr(env.props).filter((p): p is (typeof PROPS)[number]["id"] =>
    PROPS.some((x) => x.id === p),
  );
  const sfx = arr(r.sfx).filter((p): p is (typeof SFX)[number]["id"] =>
    SFX.some((x) => x.id === p),
  );
  const dur = Number(r.duration);
  return {
    id: uid("sc_"),
    title: str(r.title, 80) || `Adegan ${i + 1}`,
    environment: {
      kind: pick(ENV_KINDS, env.kind, "village"),
      description: str(env.description, 300),
      time: pick(TIMES, env.time, "day"),
      weather: pick(WEATHERS, env.weather, "clear"),
      props: [...new Set(props)].slice(0, 6),
    },
    camera: pick(CAMERAS, r.camera, i === 0 ? "wide" : "dolly-in"),
    duration: Number.isFinite(dur) ? Math.min(15, Math.max(2, Math.round(dur * 2) / 2)) : 6,
    actors,
    lines,
    sfx: [...new Set(sfx)].slice(0, 4),
  };
}

export function parseStoryboard(text: string): Storyboard {
  const raw = extractJson(text);
  const r: Raw = Loose.parse(raw);
  const characters = arr(r.characters).slice(0, 8).map(normalizeCharacter);
  // Names must be unique: they are how scenes refer to characters.
  const seen = new Set<string>();
  for (const c of characters) {
    let n = c.name;
    for (let k = 2; seen.has(n.toLowerCase()); k++) n = `${c.name} ${k}`;
    c.name = n;
    seen.add(n.toLowerCase());
  }
  const names = characters.map((c) => c.name);
  const scenes = arr(r.scenes)
    .slice(0, 16)
    .map((s, i) => normalizeScene(s, i, names));
  if (!scenes.length) throw new Error("Model tidak membuat adegan apa pun.");
  // Actors the model forgot to declare still get a consistent identity.
  for (const s of scenes)
    for (const n of [...s.actors.map((a) => a.characterId), ...s.lines.map((l) => l.speaker)])
      if (n !== "narrator" && !names.some((x) => x.toLowerCase() === n.toLowerCase())) {
        characters.push(normalizeCharacter({ name: n }, characters.length));
        names.push(n);
      }
  return {
    title: str(r.title, 80) || "Cerita tanpa judul",
    logline: str(r.logline, 300),
    music: pick(MUSIC, r.music, "tenang"),
    characters,
    scenes,
  };
}

/** Names like "Pak Burhan", "Bu Sari", "Rudi" found in a story (offline draft only). */
export function findNames(story: string): string[] {
  const out: string[] = [];
  const re = /\b(?:(Pak|Bu|Ibu|Bapak|Mbak|Mas|Kakek|Nenek|Mbah|Bang|Kak)\s+)?([A-Z][a-z]{2,})\b/g;
  const stop = new Set([
    "Dia",
    "Mereka",
    "Pemilik",
    "Saat",
    "Ketika",
    "Lalu",
    "Kemudian",
    "Setelah",
    "Akhirnya",
    "Pada",
    "Suatu",
    "Malam",
    "Pagi",
    "Siang",
    "Sore",
    "Hari",
    "Tetapi",
    "Namun",
    "Dan",
    "Itu",
    "Ini",
    "Warga",
    "Semua",
    "Tanpa",
    "Di",
    "Ke",
    "Dari",
    "Esok",
    "Keesokan",
    "Sementara",
  ]);
  for (const m of story.matchAll(re)) {
    const word = m[2] ?? "";
    if (!m[1] && stop.has(word)) continue;
    const name = m[1] ? `${m[1] === "Ibu" ? "Bu" : m[1] === "Bapak" ? "Pak" : m[1]} ${word}` : word;
    if (!out.includes(name) && !out.some((o) => o.endsWith(` ${name}`))) out.push(name);
  }
  return out.slice(0, 5);
}

/** Offline draft: splits the story into scenes with simple rules. Labelled as such in the UI. */
export function draftStoryboard(story: string): Storyboard {
  const names = findNames(story);
  const people = names.length ? names : ["Tokoh"];
  const characters = people.map((n, i) => normalizeCharacter({ name: n }, i));
  const sentences = story
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 10);
  const night = /malam|gelap/i.test(story);
  const rain = /hujan/i.test(story);
  const cams = ["wide", "dolly-in", "close-up", "over-shoulder", "tracking", "orbit"] as const;
  const scenes: Scene[] = sentences.map((s, i) => {
    const inScene = people.filter((n) => s.includes(n.split(" ").pop()!));
    const cast = (inScene.length ? inScene : [people[i % people.length]]).slice(0, 3);
    const moving = /datang|mendatangi|pergi|berjalan|pulang|menuju/i.test(s);
    const running = /lari|berlari|kabur/i.test(s);
    const angry = /marah|curiga|kesal/i.test(s);
    const sly = /diam-diam|menggeser|mencuri|licik/i.test(s);
    return normalizeScene(
      {
        title: s.length > 48 ? `${s.slice(0, 45)}…` : s,
        environment: {
          kind: /sawah|kebun|ladang|tanah|patok/i.test(s)
            ? "farm"
            : /gang/i.test(s)
              ? "alley"
              : /rumah/i.test(s)
                ? "village"
                : "village",
          time: night ? "night" : i === sentences.length - 1 && !night ? "sunset" : "day",
          weather: rain ? "rain" : "clear",
          props: /patok|tanah/i.test(s) ? ["patok", "cangkul"] : [],
        },
        camera: moving ? "tracking" : cams[i % cams.length],
        duration: Math.min(10, Math.max(4, Math.round(s.length / 14))),
        actors: cast.map((n, k) => ({
          name: n,
          action: running
            ? "run"
            : moving && k === 0
              ? "walk"
              : /patok|menggeser|mencangkul/i.test(s) && k === 0
                ? "dig"
                : cast.length > 1
                  ? "talk"
                  : "idle",
          expression: sly && k === 0 ? "sly" : angry ? "suspicious" : "neutral",
          from: moving ? "far-left" : cast.length > 1 ? (k === 0 ? "left" : "right") : "center",
          to: moving
            ? cast.length > 1
              ? "left"
              : "center"
            : cast.length > 1
              ? k === 0
                ? "left"
                : "right"
              : "center",
        })),
        lines: [{ speaker: "narrator", text: s.slice(0, 240) }],
        sfx: [moving ? "langkah" : "", night ? "jangkrik" : "burung", rain ? "hujan" : ""].filter(
          Boolean,
        ),
      },
      i,
      people,
    );
  });
  return {
    title: (story.split(/[.!?]/)[0] ?? "").slice(0, 60) || "Cerita baru",
    logline: "",
    music: /curiga|diam-diam|marah/i.test(story) ? "tegang" : "tenang",
    characters,
    scenes,
  };
}
