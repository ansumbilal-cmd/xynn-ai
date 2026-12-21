// Automatic camera: every shot is framed from the characters' real bounds at time t, never from a fixed
// position. Pure maths (no three.js objects) so it can be tested and runs the same in preview and render.
import gsap from "gsap";
import type { Cam, Shot } from "../sceneSpec";

export const ASPECT = 9 / 16;
export const FOV = 35;
export const MARGIN = 0.1;
export const TRANSITION = 0.3;

/** What the camera needs to know about one character at time t (world units, y up, faces +z). */
export interface Landmarks {
  id: string;
  /** Horizontal extent of the whole body, arms included. */
  left: number;
  right: number;
  /** Centre x of the head. */
  headX: number;
  headTop: number;
  eyeY: number;
  shoulderY: number;
  kneeY: number;
  footY: number;
  /** Front-most z of the body: framing is computed on this plane so nothing nearer gets cut. */
  front: number;
}

export interface CameraPose {
  pos: [number, number, number];
  look: [number, number, number];
}

interface Region {
  left: number;
  right: number;
  bottom: number;
  top: number;
  eye: number;
  front: number;
  widthFactor: number;
}

const HALF_SHOULDER = 1.05;

function regionFor(cam: Cam, marks: Landmarks[]): Region {
  if (cam === "wide") {
    return {
      left: Math.min(...marks.map((m) => m.left)),
      right: Math.max(...marks.map((m) => m.right)),
      bottom: Math.min(...marks.map((m) => m.footY)),
      top: Math.max(...marks.map((m) => m.headTop)),
      eye: marks.reduce((n, m) => n + m.eyeY, 0) / marks.length,
      front: Math.max(...marks.map((m) => m.front)),
      widthFactor: 1.6,
    };
  }
  if (cam === "medium") {
    return {
      left: Math.min(...marks.map((m) => m.left)),
      right: Math.max(...marks.map((m) => m.right)),
      bottom: Math.min(...marks.map((m) => m.kneeY)),
      top: Math.max(...marks.map((m) => m.headTop)),
      eye: marks.reduce((n, m) => n + m.eyeY, 0) / marks.length,
      front: Math.max(...marks.map((m) => m.front)),
      widthFactor: 1,
    };
  }
  // close: head and shoulders of one character
  const m = marks[0] as Landmarks;
  return {
    left: m.headX - HALF_SHOULDER,
    right: m.headX + HALF_SHOULDER,
    bottom: m.shoulderY - 0.35,
    top: m.headTop,
    eye: m.eyeY,
    front: m.front,
    widthFactor: 1,
  };
}

/**
 * Frames a region at 9:16 with a 10% margin on every side and the eyes on the upper third
 * whenever that does not cut the head or the required bottom (feet, knees or shoulders).
 */
export function frameRegion(cam: Cam, marks: Landmarks[]): CameraPose & { height: number } {
  const r = regionFor(cam, marks);
  const usable = 1 - 2 * MARGIN;
  const cx = (r.left + r.right) / 2;
  const contentW = (r.right - r.left) * r.widthFactor;
  const contentH = r.top - r.bottom;
  const h = Math.max(contentH / usable, contentW / (usable * ASPECT));
  const topMin = r.top + MARGIN * h;
  const topMax = r.bottom - MARGIN * h + h;
  const frameTop = Math.min(topMax, Math.max(topMin, r.eye + h / 3));
  const cy = frameTop - h / 2;
  const d = h / 2 / Math.tan((FOV * Math.PI) / 360);
  return { pos: [cx, cy, r.front + d], look: [cx, cy, r.front], height: h };
}

/** Which characters a shot frames. */
export function shotSubjects(
  shot: Shot | undefined,
  all: Landmarks[],
  busy: string | undefined,
): Landmarks[] {
  if (!shot || shot.cam === "wide") return all;
  const target = all.find((m) => m.id === shot.target);
  if (target) return [target];
  if (shot.cam === "medium") return all;
  return [all.find((m) => m.id === busy) ?? (all[0] as Landmarks)];
}

const ease = gsap.parseEase("power2.inOut");

function lerp(a: CameraPose, b: CameraPose, k: number): CameraPose {
  const mix = (x: number, y: number) => x + (y - x) * k;
  return {
    pos: [mix(a.pos[0], b.pos[0]), mix(a.pos[1], b.pos[1]), mix(a.pos[2], b.pos[2])],
    look: [mix(a.look[0], b.look[0]), mix(a.look[1], b.look[1]), mix(a.look[2], b.look[2])],
  };
}

/**
 * The camera at time t: the active shot (or a wide shot before the first one), held after a shot ends
 * until the next begins, with a 0.3 s eased move between shots. A function of t only.
 */
export function cameraAt(
  t: number,
  shots: Shot[],
  marks: Landmarks[],
  busy: string | undefined,
): CameraPose {
  let index = -1;
  for (let i = 0; i < shots.length; i++) if ((shots[i] as Shot).t[0] <= t) index = i;
  const current = index >= 0 ? shots[index] : undefined;
  const pose = (s: Shot | undefined) => frameRegion(s?.cam ?? "wide", shotSubjects(s, marks, busy));
  const target = pose(current);
  if (!current) return target;
  const k = (t - current.t[0]) / TRANSITION;
  if (k >= 1) return target;
  const previous = pose(index > 0 ? shots[index - 1] : undefined);
  return lerp(previous, target, ease(Math.max(0, k)));
}
