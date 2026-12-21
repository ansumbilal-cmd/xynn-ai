// Contact sheets for the AI review: one frame per second, 4 columns x 3 rows (12 frames) per JPEG,
// each cell labelled with its time ("t=13s"), long side at most 2048 px.
export const COLS = 4;
export const ROWS = 3;
export const PER_SHEET = COLS * ROWS;
export const MAX_SIDE = 2048;

export interface ContactSheet {
  index: number;
  seconds: number[];
  dataUrl: string;
  width: number;
  height: number;
}

/** Which seconds go on which sheet. */
export function sheetSeconds(available: number[]): number[][] {
  const sorted = [...available].sort((a, b) => a - b);
  const out: number[][] = [];
  for (let i = 0; i < sorted.length; i += PER_SHEET) out.push(sorted.slice(i, i + PER_SHEET));
  return out;
}

/** Cell size that keeps a 9:16 cell and the sheet's long side within MAX_SIDE. */
export function cellSize(thumbW: number, thumbH: number) {
  const scale = Math.min(1, MAX_SIDE / (COLS * thumbW), MAX_SIDE / (ROWS * thumbH));
  return { w: Math.floor(thumbW * scale), h: Math.floor(thumbH * scale) };
}

export function buildSheet(
  index: number,
  seconds: number[],
  thumbs: Map<number, HTMLCanvasElement>,
): ContactSheet {
  const first = thumbs.get(seconds[0] ?? 0);
  const { w, h } = cellSize(first?.width ?? 360, first?.height ?? 640);
  const canvas = document.createElement("canvas");
  canvas.width = COLS * w;
  canvas.height = ROWS * h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D tidak tersedia.");
  ctx.fillStyle = "#111318";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  seconds.forEach((s, i) => {
    const x = (i % COLS) * w;
    const y = Math.floor(i / COLS) * h;
    const img = thumbs.get(s);
    if (img) ctx.drawImage(img, x, y, w, h);
    ctx.strokeStyle = "#111318";
    ctx.lineWidth = 4;
    ctx.strokeRect(x, y, w, h);
    const label = `t=${s}s`;
    ctx.font = `700 ${Math.round(w * 0.085)}px system-ui, sans-serif`;
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = "rgba(0,0,0,0.75)";
    ctx.fillRect(x + 8, y + 8, tw + 20, w * 0.12);
    ctx.fillStyle = "#ffe066";
    ctx.textBaseline = "middle";
    ctx.fillText(label, x + 18, y + 8 + w * 0.06);
  });
  return {
    index,
    seconds,
    dataUrl: canvas.toDataURL("image/jpeg", 0.78),
    width: canvas.width,
    height: canvas.height,
  };
}

export function buildSheets(thumbs: Map<number, HTMLCanvasElement>): ContactSheet[] {
  return sheetSeconds([...thumbs.keys()]).map((secs, i) => buildSheet(i + 1, secs, thumbs));
}
