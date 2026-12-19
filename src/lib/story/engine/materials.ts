// Shared materials and procedural canvas textures (no image files to download).
import * as THREE from "three";

const mats = new Map<string, THREE.Material>();
const texs = new Map<string, THREE.Texture>();

export function mat(
  color: string,
  opts: {
    rough?: number;
    metal?: number;
    emissive?: string;
    map?: THREE.Texture;
    side?: THREE.Side;
    transparent?: boolean;
    opacity?: number;
  } = {},
): THREE.MeshStandardMaterial {
  const key = `${color}|${opts.rough ?? 0.8}|${opts.metal ?? 0}|${opts.emissive ?? ""}|${opts.map?.uuid ?? ""}|${opts.side ?? 0}|${opts.opacity ?? 1}`;
  let m = mats.get(key) as THREE.MeshStandardMaterial | undefined;
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color: opts.map ? "#ffffff" : color,
      roughness: opts.rough ?? 0.8,
      metalness: opts.metal ?? 0,
      map: opts.map ?? null,
      side: opts.side ?? THREE.FrontSide,
      transparent: opts.transparent ?? false,
      opacity: opts.opacity ?? 1,
    });
    if (opts.map) m.color.set("#ffffff");
    if (opts.emissive) {
      m.emissive.set(opts.emissive);
      m.emissiveIntensity = 0;
      m.userData["night"] = true;
    }
    mats.set(key, m);
  }
  return m;
}

/** Window glass / lamp materials glow at night: the world toggles every material flagged `night`. */
export function setNight(on: boolean, strength = 1.4) {
  for (const m of mats.values())
    if (m.userData["night"])
      (m as THREE.MeshStandardMaterial).emissiveIntensity = on ? strength : 0;
}

/** Seeded random, so the same scene always builds the same world. */
export function rng(seed: string | number): () => number {
  let h = typeof seed === "number" ? seed >>> 0 : 2166136261;
  if (typeof seed === "string")
    for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvasTex(
  key: string,
  size: number,
  draw: (g: CanvasRenderingContext2D, s: number) => void,
  repeat = 1,
): THREE.Texture {
  let t = texs.get(key);
  if (t) return t;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  draw(c.getContext("2d")!, size);
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  texs.set(key, t);
  return t;
}

function noise(
  g: CanvasRenderingContext2D,
  s: number,
  base: string,
  spots: string[],
  n: number,
  r: number,
  seed: string,
) {
  const rand = rng(seed);
  g.fillStyle = base;
  g.fillRect(0, 0, s, s);
  for (let i = 0; i < n; i++) {
    g.fillStyle = spots[Math.floor(rand() * spots.length)]!;
    g.globalAlpha = 0.25 + rand() * 0.5;
    const x = rand() * s,
      y = rand() * s,
      rr = rand() * r + 0.5;
    g.fillRect(x, y, rr, rr * (0.6 + rand()));
  }
  g.globalAlpha = 1;
}

export const textures = {
  grass: () =>
    canvasTex(
      "grass",
      256,
      (g, s) =>
        noise(g, s, "#6f9a3e", ["#5d8a33", "#86ad4c", "#4f7a2b", "#9bbf5a"], 4000, 3, "grass"),
      40,
    ),
  dirt: () =>
    canvasTex(
      "dirt",
      256,
      (g, s) => noise(g, s, "#a0815a", ["#8d6f4b", "#b49470", "#7a5f40"], 3000, 3, "dirt"),
      12,
    ),
  asphalt: () =>
    canvasTex(
      "asphalt",
      256,
      (g, s) => noise(g, s, "#4a4c50", ["#3d3f43", "#5a5c60", "#2f3134"], 5000, 2, "asphalt"),
      10,
    ),
  concrete: () =>
    canvasTex(
      "concrete",
      256,
      (g, s) => noise(g, s, "#a9a59c", ["#9a968d", "#b8b4ab", "#8e8a82"], 3000, 2, "concrete"),
      6,
    ),
  tiles: () =>
    canvasTex(
      "tiles",
      128,
      (g, s) => {
        g.fillStyle = "#b3532f";
        g.fillRect(0, 0, s, s);
        for (let y = 0; y < s; y += 16) {
          g.fillStyle = "#8f3d21";
          g.fillRect(0, y + 12, s, 4);
          for (let x = (y / 16) % 2 ? 8 : 0; x < s; x += 16) {
            g.fillStyle = "rgba(0,0,0,0.18)";
            g.fillRect(x, y, 2, 14);
          }
        }
      },
      3,
    ),
  brick: () =>
    canvasTex(
      "brick",
      128,
      (g, s) => {
        g.fillStyle = "#c9c2b5";
        g.fillRect(0, 0, s, s);
        for (let y = 0; y < s; y += 16)
          for (let x = (y / 16) % 2 ? -16 : 0; x < s; x += 32) {
            g.fillStyle = ["#a65a3e", "#b0624a", "#9c5238"][(x + y) % 3]!;
            g.fillRect(x + 1, y + 1, 30, 14);
          }
      },
      2,
    ),
  wood: () =>
    canvasTex(
      "wood",
      128,
      (g, s) => {
        g.fillStyle = "#8a5a33";
        g.fillRect(0, 0, s, s);
        const r = rng("wood");
        for (let i = 0; i < 40; i++) {
          g.strokeStyle = `rgba(${60 + r() * 40},${35 + r() * 20},15,0.5)`;
          g.beginPath();
          const y = r() * s;
          g.moveTo(0, y);
          g.bezierCurveTo(s / 3, y + r() * 6 - 3, (2 * s) / 3, y + r() * 6 - 3, s, y);
          g.stroke();
        }
      },
      1,
    ),
  rice: () =>
    canvasTex(
      "rice",
      256,
      (g, s) => {
        noise(g, s, "#7fb24a", ["#6aa23a", "#95c45e", "#5c9433"], 3000, 2, "rice");
        g.fillStyle = "rgba(60,90,30,0.35)";
        for (let x = 0; x < s; x += 8) g.fillRect(x, 0, 2, s);
      },
      14,
    ),
  batik: (color: string) =>
    canvasTex(
      `batik${color}`,
      128,
      (g, s) => {
        g.fillStyle = color;
        g.fillRect(0, 0, s, s);
        g.strokeStyle = "rgba(255,240,200,0.75)";
        g.lineWidth = 3;
        for (let y = 0; y < s; y += 32)
          for (let x = 0; x < s; x += 32) {
            g.beginPath();
            g.arc(x + 16, y + 16, 10, 0, Math.PI * 2);
            g.stroke();
            g.beginPath();
            g.moveTo(x + 16, y + 2);
            g.lineTo(x + 16, y + 30);
            g.moveTo(x + 2, y + 16);
            g.lineTo(x + 30, y + 16);
            g.stroke();
          }
        g.fillStyle = "rgba(40,20,5,0.55)";
        for (let y = 0; y < s; y += 32)
          for (let x = 0; x < s; x += 32) g.fillRect(x + 14, y + 14, 4, 4);
      },
      2,
    ),
  plaid: (color: string) =>
    canvasTex(
      `plaid${color}`,
      64,
      (g, s) => {
        g.fillStyle = color;
        g.fillRect(0, 0, s, s);
        g.fillStyle = "rgba(0,0,0,0.25)";
        for (let i = 0; i < s; i += 16) {
          g.fillRect(i, 0, 6, s);
          g.fillRect(0, i, s, 6);
        }
        g.fillStyle = "rgba(255,255,255,0.18)";
        for (let i = 8; i < s; i += 16) {
          g.fillRect(i, 0, 2, s);
          g.fillRect(0, i, s, 2);
        }
      },
      3,
    ),
};

const reps = new Map<string, THREE.Texture>();
/** Same texture with its own tiling (cached), for surfaces of different sizes. */
export function rep(t: THREE.Texture, x: number, y = x): THREE.Texture {
  const key = `${t.uuid}|${x}|${y}`;
  let r = reps.get(key);
  if (!r) {
    r = t.clone();
    r.repeat.set(x, y);
    r.needsUpdate = true;
    reps.set(key, r);
  }
  return r;
}
