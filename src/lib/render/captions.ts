// Captions drawn with Canvas 2D from time t only: white bold text with a dark outline, shown inside their
// time range, placed where they do not cover a face and never in the top 15% (reserved for UI overlays).
import type { Caption, SceneSpec } from "../sceneSpec";
import type { FaceRect } from "./scene";

export const UI_BAND = 0.15;
const SLOTS = [0.8, 0.88, 0.7, 0.6, 0.3, 0.22];
const FONT = '"Arial Black", "Helvetica Neue", Arial, system-ui, sans-serif';

export interface PlacedCaption {
  caption: Caption;
  lines: string[];
  px: number;
  /** Centre, 0..1 of the canvas. */
  cx: number;
  cy: number;
  /** Box, 0..1 of the canvas. */
  box: FaceRect;
  scale: number;
  alpha: number;
}

function overlap(a: FaceRect, b: FaceRect) {
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  return w > 0 && h > 0 ? w * h : 0;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width <= maxW || !line) line = next;
    else {
      lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** Lays out the captions visible at t. Pure apart from text measuring. */
export function layoutCaptions(
  ctx: CanvasRenderingContext2D,
  spec: SceneSpec,
  t: number,
  w: number,
  h: number,
  faces: FaceRect[],
): PlacedCaption[] {
  const active = spec.captions.filter((c) => t >= c.t[0] && t <= c.t[1]);
  const placed: PlacedCaption[] = [];
  const guard = faces.map((f) => ({
    x0: f.x0 - 0.03,
    x1: f.x1 + 0.03,
    y0: f.y0 - 0.02,
    y1: f.y1 + 0.02,
  }));
  for (const caption of active) {
    let px = (caption.size * w) / 1080;
    let lines: string[] = [];
    const maxW = w * 0.88;
    for (let i = 0; i < 8; i++) {
      ctx.font = `900 ${px}px ${FONT}`;
      lines = wrap(ctx, caption.text, maxW);
      const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
      if (widest <= maxW && lines.length <= 3) break;
      px *= 0.85;
    }
    ctx.font = `900 ${px}px ${FONT}`;
    const bw = Math.max(...lines.map((l) => ctx.measureText(l).width)) / w + 0.04;
    const bh = (lines.length * px * 1.1) / h + 0.02;
    let best: { cy: number; cost: number } | null = null;
    for (const slot of SLOTS) {
      const cy = Math.min(1 - bh / 2 - 0.02, Math.max(UI_BAND + bh / 2, slot));
      const box = { x0: 0.5 - bw / 2, x1: 0.5 + bw / 2, y0: cy - bh / 2, y1: cy + bh / 2 };
      const cost = [...guard, ...placed.map((p) => p.box)].reduce((n, f) => n + overlap(box, f), 0);
      if (!best || cost < best.cost) best = { cy, cost };
      if (cost === 0) break;
    }
    const cy = best?.cy ?? 0.8;
    const age = t - caption.t[0];
    const left = caption.t[1] - t;
    const pop = Math.min(1, age / 0.14);
    // Overshoot pop-in, then a short fade at the end.
    const scale = pop < 1 ? 0.6 + 0.4 * pop + Math.sin(pop * Math.PI) * 0.12 : 1;
    placed.push({
      caption,
      lines,
      px,
      cx: 0.5,
      cy,
      box: { x0: 0.5 - bw / 2, x1: 0.5 + bw / 2, y0: cy - bh / 2, y1: cy + bh / 2 },
      scale,
      alpha: Math.max(0, Math.min(1, left / 0.08)),
    });
  }
  return placed;
}

export function drawCaptions(
  ctx: CanvasRenderingContext2D,
  spec: SceneSpec,
  t: number,
  w: number,
  h: number,
  faces: FaceRect[],
) {
  for (const p of layoutCaptions(ctx, spec, t, w, h, faces)) {
    ctx.save();
    ctx.globalAlpha = p.alpha;
    ctx.translate(p.cx * w, p.cy * h);
    ctx.rotate(((p.caption.tilt ?? 0) * Math.PI) / 180);
    ctx.scale(p.scale, p.scale);
    ctx.font = `900 ${p.px}px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.miterLimit = 2;
    ctx.lineWidth = Math.max(4, p.px * 0.16);
    ctx.strokeStyle = "#111318";
    ctx.fillStyle = "#ffffff";
    const lh = p.px * 1.1;
    p.lines.forEach((line, i) => {
      const y = (i - (p.lines.length - 1) / 2) * lh;
      ctx.strokeText(line, 0, y);
      ctx.fillText(line, 0, y);
    });
    ctx.restore();
  }
}
