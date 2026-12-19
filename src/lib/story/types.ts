// 3D Story Studio data model. Pure types + constants, shared by the server (storyboard) and the browser engine.

export const ENV_KINDS = [
  { id: "village", label: "Desa" },
  { id: "neighborhood", label: "Perumahan" },
  { id: "alley", label: "Gang" },
  { id: "garage", label: "Rumah & garasi" },
  { id: "farm", label: "Sawah / kebun" },
  { id: "public", label: "Tempat umum (pos ronda, warung)" },
  { id: "custom", label: "Kustom (dari deskripsi)" },
] as const;
export type EnvKind = (typeof ENV_KINDS)[number]["id"];

export const TIMES = [
  { id: "day", label: "Siang" },
  { id: "sunset", label: "Senja" },
  { id: "night", label: "Malam" },
] as const;
export type TimeOfDay = (typeof TIMES)[number]["id"];

export const WEATHERS = [
  { id: "clear", label: "Cerah" },
  { id: "cloudy", label: "Mendung" },
  { id: "rain", label: "Hujan" },
] as const;
export type Weather = (typeof WEATHERS)[number]["id"];

export const CAMERAS = [
  { id: "wide", label: "Wide / establishing" },
  { id: "dolly-in", label: "Dolly in (mendekat)" },
  { id: "orbit", label: "Orbit (memutar)" },
  { id: "pan", label: "Pan samping" },
  { id: "close-up", label: "Close-up wajah pembicara" },
  { id: "over-shoulder", label: "Over the shoulder" },
  { id: "tracking", label: "Tracking (ikut berjalan)" },
  { id: "low-angle", label: "Low angle dramatis" },
] as const;
export type CameraMove = (typeof CAMERAS)[number]["id"];

export const ACTIONS = [
  { id: "idle", label: "Berdiri" },
  { id: "walk", label: "Berjalan" },
  { id: "run", label: "Berlari" },
  { id: "sit", label: "Duduk" },
  { id: "talk", label: "Bicara" },
  { id: "dig", label: "Mencangkul / menggeser" },
  { id: "point", label: "Menunjuk" },
  { id: "knock", label: "Mengetuk pintu" },
] as const;
export type Action = (typeof ACTIONS)[number]["id"];

export const EXPRESSIONS = [
  { id: "neutral", label: "Netral" },
  { id: "happy", label: "Senang" },
  { id: "angry", label: "Marah" },
  { id: "sad", label: "Sedih" },
  { id: "surprised", label: "Kaget" },
  { id: "suspicious", label: "Curiga" },
  { id: "scared", label: "Takut" },
  { id: "sly", label: "Licik" },
] as const;
export type Expression = (typeof EXPRESSIONS)[number]["id"];

/** Stage marks, so the AI and the editor can place actors without raw coordinates. */
export const MARKS = [
  { id: "left", label: "Kiri", pos: [-2.2, 0] },
  { id: "center", label: "Tengah", pos: [0, 0] },
  { id: "right", label: "Kanan", pos: [2.2, 0] },
  { id: "front", label: "Depan", pos: [0, 2.2] },
  { id: "back", label: "Belakang", pos: [0, -2.6] },
  { id: "far-left", label: "Jauh kiri", pos: [-6, 1] },
  { id: "far-right", label: "Jauh kanan", pos: [6, 1] },
  { id: "door", label: "Depan pintu rumah", pos: [0, -3.4] },
] as const;
export type Mark = (typeof MARKS)[number]["id"];

export const PROPS = [
  { id: "patok", label: "Patok tanah" },
  { id: "motor", label: "Motor" },
  { id: "sepeda", label: "Sepeda" },
  { id: "bangku", label: "Bangku" },
  { id: "meja", label: "Meja & kursi" },
  { id: "gerobak", label: "Gerobak" },
  { id: "jemuran", label: "Jemuran" },
  { id: "pot", label: "Pot bunga" },
  { id: "cangkul", label: "Cangkul" },
  { id: "lampu", label: "Lampu jalan" },
  { id: "kentongan", label: "Kentongan" },
  { id: "ayam", label: "Ayam" },
] as const;
export type PropId = (typeof PROPS)[number]["id"];

export const SFX = [
  { id: "langkah", label: "Langkah kaki" },
  { id: "ketuk", label: "Ketuk pintu" },
  { id: "hujan", label: "Hujan" },
  { id: "angin", label: "Angin" },
  { id: "jangkrik", label: "Jangkrik malam" },
  { id: "burung", label: "Burung pagi" },
  { id: "motor", label: "Suara motor" },
  { id: "cangkul", label: "Cangkul ke tanah" },
  { id: "kejut", label: "Efek kaget" },
  { id: "petir", label: "Petir" },
] as const;
export type SfxId = (typeof SFX)[number]["id"];

export const MUSIC = [
  { id: "none", label: "Tanpa musik" },
  { id: "tenang", label: "Tenang (gamelan pelan)" },
  { id: "tegang", label: "Tegang / misteri" },
  { id: "sedih", label: "Sedih" },
  { id: "ceria", label: "Ceria" },
  { id: "upload", label: "File musik sendiri" },
] as const;
export type MusicId = (typeof MUSIC)[number]["id"];

export const ASPECTS = [
  { id: "9:16", label: "9:16 Vertikal", w: 9, h: 16 },
  { id: "16:9", label: "16:9 Landscape", w: 16, h: 9 },
  { id: "1:1", label: "1:1 Persegi", w: 1, h: 1 },
] as const;
export type Aspect = (typeof ASPECTS)[number]["id"];
export type Resolution = 720 | 1080;

export function outputSize(aspect: Aspect, res: Resolution): { width: number; height: number } {
  const a = ASPECTS.find((x) => x.id === aspect) ?? ASPECTS[0];
  // The short side is the resolution (720p = 720 px short side); sides kept even for video encoders.
  const even = (n: number) => Math.round(n / 2) * 2;
  if (a.w <= a.h) return { width: res, height: even((res * a.h) / a.w) };
  return { width: even((res * a.w) / a.h), height: res };
}

export const OUTFITS = [
  { id: "kaos", label: "Kaos" },
  { id: "kemeja", label: "Kemeja" },
  { id: "batik", label: "Batik" },
  { id: "koko", label: "Baju koko + sarung" },
  { id: "kebaya", label: "Kebaya / daster" },
  { id: "seragam", label: "Seragam sekolah" },
  { id: "jaket", label: "Jaket" },
] as const;
export type Outfit = (typeof OUTFITS)[number]["id"];

export const HEADWEAR = [
  { id: "none", label: "Tanpa" },
  { id: "peci", label: "Peci" },
  { id: "kerudung", label: "Kerudung" },
  { id: "topi", label: "Topi" },
  { id: "caping", label: "Caping" },
] as const;
export type Headwear = (typeof HEADWEAR)[number]["id"];

export const HAIRSTYLES = [
  { id: "short", label: "Pendek" },
  { id: "bald", label: "Botak / tipis" },
  { id: "long", label: "Panjang" },
  { id: "bun", label: "Sanggul" },
  { id: "spiky", label: "Jabrik" },
] as const;
export type HairStyle = (typeof HAIRSTYLES)[number]["id"];

export const BUILDS = [
  { id: "slim", label: "Kurus" },
  { id: "normal", label: "Sedang" },
  { id: "chubby", label: "Gemuk" },
] as const;
export type BodyBuild = (typeof BUILDS)[number]["id"];

export const AGES = [
  { id: "child", label: "Anak" },
  { id: "teen", label: "Remaja" },
  { id: "adult", label: "Dewasa" },
  { id: "elder", label: "Lansia" },
] as const;
export type AgeGroup = (typeof AGES)[number]["id"];

/** A reusable character identity: the same look in every scene and project. */
export interface Character {
  id: string;
  name: string;
  description: string;
  gender: "male" | "female";
  age: AgeGroup;
  build: BodyBuild;
  skin: string; // hex
  hair: string; // hex
  hairStyle: HairStyle;
  outfit: Outfit;
  top: string; // hex
  bottom: string; // hex
  headwear: Headwear;
  glasses: boolean;
  mustache: boolean;
  /** Key of an imported GLB/GLTF in the browser asset store. */
  modelKey?: string | undefined;
  modelName?: string | undefined;
  /** Small JPEG data URL of the reference picture the user imported. */
  refImage?: string | undefined;
  createdAt: number;
  updatedAt: number;
}

export interface Actor {
  characterId: string;
  action: Action;
  expression: Expression;
  from: Mark;
  to: Mark;
}

export interface Line {
  /** characterId, or "narrator". */
  speaker: string;
  text: string;
}

export interface Scene {
  id: string;
  title: string;
  environment: {
    kind: EnvKind;
    description: string;
    time: TimeOfDay;
    weather: Weather;
    props: PropId[];
  };
  camera: CameraMove;
  duration: number; // seconds
  actors: Actor[];
  lines: Line[];
  sfx: SfxId[];
  /** Key of a voice recording (or uploaded audio) for this scene in the asset store. */
  voiceKey?: string | undefined;
}

export interface StoryProject {
  id: string;
  title: string;
  story: string;
  logline: string;
  aspect: Aspect;
  resolution: Resolution;
  characterIds: string[];
  scenes: Scene[];
  music: MusicId;
  musicKey?: string | undefined;
  musicVolume: number; // 0..1
  sfxVolume: number;
  subtitles: boolean;
  /** Model that wrote the storyboard, as reported by the API ("" for the offline draft). */
  generatedBy: string;
  createdAt: number;
  updatedAt: number;
}

export function uid(prefix = ""): string {
  const r =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}${r}`;
}

export function projectDuration(p: Pick<StoryProject, "scenes">): number {
  return p.scenes.reduce((n, s) => n + s.duration, 0);
}

/** Subtitle timing: lines share the scene, weighted by their length. */
export function lineTimings(scene: Scene): { start: number; end: number; line: Line }[] {
  const lines = scene.lines.filter((l) => l.text.trim());
  if (!lines.length) return [];
  const pad = Math.min(0.4, scene.duration * 0.05);
  const span = Math.max(0.5, scene.duration - pad * 2);
  const weights = lines.map((l) => Math.max(8, l.text.length));
  const total = weights.reduce((a, b) => a + b, 0);
  let t = pad;
  return lines.map((line, i) => {
    const d = (span * weights[i]!) / total;
    const out = { start: t, end: t + d, line };
    t += d;
    return out;
  });
}
