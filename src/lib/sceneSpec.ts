// Animation Studio: the ONLY thing a model writes is a SceneSpec (data). The 3D engine in src/lib/render
// turns it into pictures; no model ever writes three.js code. Shared by the browser and the server.

export const POSES = ["stand", "yell", "point", "walk", "sit", "wave"] as const;
export const FACES = ["neutral", "happy", "angry", "yell", "sad", "surprised"] as const;
export const CAMS = ["wide", "medium", "close"] as const;
export const HAIR_STYLES = ["short", "long", "curly", "spiky", "bald"] as const;
export const PROP_KINDS = ["box", "table", "chair", "plant", "lamp", "tree"] as const;

export type Pose = (typeof POSES)[number];
export type Face = (typeof FACES)[number];
export type Cam = (typeof CAMS)[number];
export type HairStyle = (typeof HAIR_STYLES)[number];
export type PropKind = (typeof PROP_KINDS)[number];
export type Range = [number, number];

export interface CastMember {
  shirt: string;
  /** A colour ("#2a1d1a") or a style and colour (["curly", "#2a1d1a"]). */
  hair: string | [HairStyle, string];
  pants?: string;
  skin?: string;
}
export interface Shot {
  t: Range;
  cam: Cam;
  target?: string;
}
export interface Act {
  who: string;
  t: Range;
  pose: Pose;
  face?: Face;
}
export interface Caption {
  text: string;
  t: Range;
  /** Pixel size at 1080 px canvas width. */
  size: number;
  /** Degrees. */
  tilt?: number;
}
export interface Prop {
  kind: PropKind;
  /** -6..6, the same stage grid as the characters. */
  x: number;
  /** Depth; behind the cast by default. */
  z?: number;
  color?: string;
}
export interface SceneSpec {
  duration: number;
  fps: number;
  audioUrl?: string;
  cast: Record<string, CastMember>;
  shots: Shot[];
  acts: Act[];
  captions: Caption[];
  props?: Prop[];
  background?: string;
  floor?: string;
}

export const LIMITS = {
  maxCast: 4,
  maxProps: 6,
  minDuration: 1,
  maxDuration: 180,
  stageHalfWidth: 6,
  minSpacing: 2.5,
  captionMin: 40,
  captionMax: 240,
  captionChars: 60,
} as const;

export class SceneSpecError extends Error {}

const HEX = /^#[0-9a-fA-F]{6}$/;
const PALETTE = ["#2f6bff", "#e8579a", "#22a06b", "#f59e0b"];
const HAIRS = ["#2a1d1a", "#6b3a1e", "#111111", "#c58b3a"];

function num(v: unknown, fallback: number): number {
  const n = typeof v === "string" ? Number.parseFloat(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : fallback;
}
function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}
function hex(v: unknown, fallback: string): string {
  return typeof v === "string" && HEX.test(v.trim()) ? v.trim().toLowerCase() : fallback;
}
function pick<T extends string>(v: unknown, list: readonly T[], fallback: T): T {
  const s = typeof v === "string" ? v.trim().toLowerCase() : "";
  return (list as readonly string[]).includes(s) ? (s as T) : fallback;
}
function record(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}
function range(v: unknown, duration: number): Range | null {
  if (!Array.isArray(v) || v.length < 2) return null;
  const a = clamp(num(v[0], Number.NaN), 0, duration);
  const b = clamp(num(v[1], Number.NaN), 0, duration);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b - a < 0.05) return null;
  return [round(a), round(b)];
}
function round(n: number) {
  return Math.round(n * 1000) / 1000;
}

export function hairOf(m: CastMember): { style: HairStyle; color: string } {
  if (Array.isArray(m.hair)) return { style: m.hair[0], color: m.hair[1] };
  return { style: "short", color: m.hair };
}

/**
 * Turns anything a model (or a person) wrote into a valid SceneSpec, applying the studio's rules:
 * at most 4 characters and 6 props, times inside the scene, known poses, faces and shots only.
 * Returns the warnings so the screen can say what it changed. Throws only when nothing usable is left.
 */
export function normalizeSceneSpec(input: unknown): { spec: SceneSpec; warnings: string[] } {
  const raw = record(input);
  const warnings: string[] = [];
  const duration = round(clamp(num(raw["duration"], 10), LIMITS.minDuration, LIMITS.maxDuration));
  const fps = Math.round(clamp(num(raw["fps"], 24), 12, 60));

  const castIn = Object.entries(record(raw["cast"]));
  if (castIn.length === 0) throw new SceneSpecError('Scene butuh minimal 1 karakter di "cast".');
  if (castIn.length > LIMITS.maxCast)
    warnings.push(
      `Maksimal ${LIMITS.maxCast} karakter; ${castIn.length - LIMITS.maxCast} sisanya diabaikan.`,
    );
  const cast: Record<string, CastMember> = {};
  castIn.slice(0, LIMITS.maxCast).forEach(([id, value], i) => {
    const key = id.trim().slice(0, 24) || `char${i + 1}`;
    const m = record(value);
    const hairRaw = m["hair"];
    let hair: CastMember["hair"];
    if (Array.isArray(hairRaw))
      hair = [
        pick(hairRaw[0], HAIR_STYLES, "short"),
        hex(hairRaw[1], HAIRS[i % HAIRS.length] ?? "#2a1d1a"),
      ];
    else hair = hex(hairRaw, HAIRS[i % HAIRS.length] ?? "#2a1d1a");
    const member: CastMember = {
      shirt: hex(m["shirt"], PALETTE[i % PALETTE.length] ?? "#2f6bff"),
      hair,
    };
    if (typeof m["pants"] === "string") member.pants = hex(m["pants"], "#2b2f3a");
    if (typeof m["skin"] === "string") member.skin = hex(m["skin"], "#f1c7a5");
    cast[key] = member;
  });
  const ids = Object.keys(cast);
  const has = (id: unknown): id is string => typeof id === "string" && id in cast;

  const shots: Shot[] = [];
  for (const s of Array.isArray(raw["shots"]) ? raw["shots"] : []) {
    const r = record(s);
    const t = range(r["t"], duration);
    if (!t) continue;
    // "close:mom" is accepted as cam "close" with target "mom".
    const [camWord, inlineTarget] = String(r["cam"] ?? "wide").split(":");
    const shot: Shot = { t, cam: pick(camWord, CAMS, "wide") };
    const target = r["target"] ?? inlineTarget;
    if (has(target)) shot.target = target;
    else if (target !== undefined && target !== "")
      warnings.push(`Shot menarget "${String(target)}" yang tidak ada di cast.`);
    shots.push(shot);
  }
  shots.sort((a, b) => a.t[0] - b.t[0]);

  const acts: Act[] = [];
  for (const a of Array.isArray(raw["acts"]) ? raw["acts"] : []) {
    const r = record(a);
    const t = range(r["t"], duration);
    if (!t) continue;
    if (!has(r["who"])) {
      warnings.push(`Aksi untuk "${String(r["who"])}" diabaikan: tidak ada di cast.`);
      continue;
    }
    const act: Act = { who: r["who"], t, pose: pick(r["pose"], POSES, "stand") };
    if (r["face"] !== undefined) act.face = pick(r["face"], FACES, "neutral");
    acts.push(act);
  }
  acts.sort((a, b) => a.t[0] - b.t[0]);

  const captions: Caption[] = [];
  for (const c of Array.isArray(raw["captions"]) ? raw["captions"] : []) {
    const r = record(c);
    const text = String(r["text"] ?? "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, LIMITS.captionChars);
    const t = range(r["t"], duration);
    if (!text || !t) continue;
    const caption: Caption = {
      text,
      t,
      size: Math.round(clamp(num(r["size"], 120), LIMITS.captionMin, LIMITS.captionMax)),
    };
    const tilt = num(r["tilt"], 0);
    if (tilt) caption.tilt = round(clamp(tilt, -15, 15));
    captions.push(caption);
  }
  captions.sort((a, b) => a.t[0] - b.t[0]);

  const propsIn = Array.isArray(raw["props"]) ? raw["props"] : [];
  if (propsIn.length > LIMITS.maxProps)
    warnings.push(
      `Maksimal ${LIMITS.maxProps} properti; ${propsIn.length - LIMITS.maxProps} sisanya diabaikan.`,
    );
  const props: Prop[] = propsIn.slice(0, LIMITS.maxProps).map((p) => {
    const r = record(p);
    const prop: Prop = {
      kind: pick(r["kind"], PROP_KINDS, "box"),
      x: round(clamp(num(r["x"], 0), -LIMITS.stageHalfWidth, LIMITS.stageHalfWidth)),
    };
    if (r["z"] !== undefined) prop.z = round(clamp(num(r["z"], -3), -6, -1.5));
    if (typeof r["color"] === "string") prop.color = hex(r["color"], "#b08968");
    return prop;
  });

  const spec: SceneSpec = { duration, fps, cast, shots, acts, captions };
  if (props.length) spec.props = props;
  if (typeof raw["audioUrl"] === "string" && raw["audioUrl"].trim())
    spec.audioUrl = raw["audioUrl"].trim();
  if (typeof raw["background"] === "string") spec.background = hex(raw["background"], "#cfe3ff");
  if (typeof raw["floor"] === "string") spec.floor = hex(raw["floor"], "#e9dcc6");
  if (ids.length === 0) throw new SceneSpecError("Scene butuh minimal 1 karakter.");
  return { spec, warnings };
}

/** Where each character stands: centred on x, at least 2.5 apart, inside -6..6. */
export function castLayout(ids: string[]): Map<string, number> {
  const n = ids.length;
  const spacing = n > 1 ? clamp(10 / (n - 1), 3, 4) : 0;
  const map = new Map<string, number>();
  ids.forEach((id, i) => map.set(id, round((i - (n - 1) / 2) * spacing)));
  return map;
}

/** Seconds that need a fresh render: each problem second ±1 s, merged, as [start, end) whole seconds. */
export function problemRanges(times: number[], totalSeconds: number): Range[] {
  const total = Math.ceil(totalSeconds);
  const marks = times
    .filter((t) => Number.isFinite(t))
    .map((t) => [Math.max(0, Math.floor(t) - 1), Math.min(total, Math.floor(t) + 2)] as Range)
    .filter(([a, b]) => b > a)
    .sort((a, b) => a[0] - b[0]);
  const out: Range[] = [];
  for (const r of marks) {
    const last = out[out.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else out.push([r[0], r[1]]);
  }
  return out;
}

/** JSON schema described in words, for the model that rewrites a SceneSpec. */
export const SCENE_SPEC_SCHEMA = `{
  "duration": number (seconds),
  "fps": number (default 24),
  "cast": { "<id>": { "shirt": "#rrggbb", "hair": "#rrggbb" | ["short"|"long"|"curly"|"spiky"|"bald", "#rrggbb"], "pants"?: "#rrggbb", "skin"?: "#rrggbb" } }  (max 4),
  "shots": [ { "t": [start, end], "cam": "wide"|"medium"|"close", "target"?: "<cast id>" } ],
  "acts": [ { "who": "<cast id>", "t": [start, end], "pose": "stand"|"yell"|"point"|"walk"|"sit"|"wave", "face"?: "neutral"|"happy"|"angry"|"yell"|"sad"|"surprised" } ],
  "captions": [ { "text": string (max 2-4 words), "t": [start, end], "size": number 40-240, "tilt"?: degrees -15..15 } ],
  "props"?: [ { "kind": "box"|"table"|"chair"|"plant"|"lamp"|"tree", "x": -6..6, "z"?: -6..-1.5, "color"?: "#rrggbb" } ]  (max 6),
  "background"?: "#rrggbb", "floor"?: "#rrggbb"
}`;

export const DEFAULT_SCENE_SPEC: SceneSpec = {
  duration: 10,
  fps: 24,
  cast: {
    hero: { shirt: "#2f6bff", hair: ["curly", "#2a1d1a"], pants: "#27324a" },
    mom: { shirt: "#e8579a", hair: ["long", "#6b3a1e"], pants: "#3b2f4a" },
  },
  shots: [
    { t: [0, 2.3], cam: "wide" },
    { t: [2.3, 3.8], cam: "medium", target: "hero" },
    { t: [3.8, 5.5], cam: "close", target: "mom" },
    { t: [5.5, 7.5], cam: "medium", target: "mom" },
    { t: [7.5, 10], cam: "wide" },
  ],
  acts: [
    { who: "hero", t: [0.3, 2.2], pose: "wave", face: "happy" },
    { who: "hero", t: [2.4, 3.7], pose: "point", face: "surprised" },
    { who: "mom", t: [4.6, 5.4], pose: "yell", face: "yell" },
    { who: "mom", t: [5.6, 7.4], pose: "point", face: "angry" },
    { who: "hero", t: [7.6, 9.8], pose: "walk", face: "sad" },
    { who: "mom", t: [7.8, 9.8], pose: "sit", face: "neutral" },
  ],
  captions: [
    { text: "IN THIS TOWN", t: [0.2, 2.2], size: 120 },
    { text: "MY MOM", t: [2.4, 3.7], size: 150 },
    { text: "HUSSS!", t: [4.6, 5.4], size: 200, tilt: 4 },
    { text: "NO PHONES.", t: [5.6, 7.4], size: 130, tilt: -3 },
    { text: "OK MOM…", t: [7.8, 9.8], size: 120 },
  ],
  props: [
    { kind: "plant", x: -5.5 },
    { kind: "table", x: 0, z: -3.2 },
    { kind: "lamp", x: 5.2 },
  ],
  background: "#cfe3ff",
  floor: "#e9dcc6",
};
