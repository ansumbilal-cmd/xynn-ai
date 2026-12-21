// Prompts and parsers for the Animation Studio review. Shared by the server functions and tests.
import { SCENE_SPEC_SCHEMA, type SceneSpec } from "../sceneSpec";

export const QA_PROMPT =
  "Kamu QA video 9:16. Periksa frame: gambar penuh layar, karakter tidak terpotong, tidak ada objek melayang, caption terbaca dan tidak menutupi wajah, proporsi karakter konsisten, komposisi tidak berantakan. Balas JSON: {sheet, ok:boolean, issues:[{t, masalah, saran_perbaikan}]}";

export interface ReviewIssue {
  t: number;
  masalah: string;
  saran_perbaikan: string;
}
export interface SheetReview {
  sheet: number;
  ok: boolean;
  issues: ReviewIssue[];
}

export function qaUserText(sheet: number, seconds: number[]) {
  return `Sheet ${sheet}. Setiap sel berlabel waktu (t=..s). Detik di sheet ini: ${seconds.join(", ")}. Isi "t" dengan angka detik dari label sel yang bermasalah. Jawab hanya JSON.`;
}

function firstJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced?.[1] ?? text;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("Tidak ada JSON di jawaban.");
  return JSON.parse(body.slice(start, end + 1));
}

/** Reads the model's QA answer; times outside the sheet are snapped to its nearest second. */
export function parseSheetReview(text: string, sheet: number, seconds: number[]): SheetReview {
  const raw = firstJson(text) as Record<string, unknown>;
  const list = Array.isArray(raw["issues"]) ? raw["issues"] : [];
  const issues: ReviewIssue[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const m = String(r["t"] ?? "").match(/-?\d+(\.\d+)?/);
    let t = m ? Number.parseFloat(m[0]) : Number.NaN;
    if (!Number.isFinite(t)) t = seconds[0] ?? 0;
    if (seconds.length && !seconds.includes(Math.round(t)))
      t = seconds.reduce(
        (best, s) => (Math.abs(s - t) < Math.abs(best - t) ? s : best),
        seconds[0] as number,
      );
    const masalah = String(r["masalah"] ?? r["issue"] ?? "")
      .trim()
      .slice(0, 300);
    if (!masalah) continue;
    issues.push({
      t: Math.round(t),
      masalah,
      saran_perbaikan: String(r["saran_perbaikan"] ?? r["fix"] ?? "")
        .trim()
        .slice(0, 300),
    });
  }
  return { sheet, ok: issues.length === 0, issues };
}

export function fixSystem() {
  return `Kamu memperbaiki SceneSpec untuk video animasi 9:16. Kamu TIDAK menulis kode, hanya data JSON.
Skema (wajib persis):
${SCENE_SPEC_SCHEMA}
Aturan: maksimal 4 karakter dan 6 properti; id di "who"/"target" harus ada di "cast"; caption pendek dan tidak menutupi wajah (kalau ada masalah caption, perkecil "size", pendekkan teks, atau geser waktunya); kalau karakter terpotong, pakai "cam" yang lebih lebar atau "target" yang benar; jangan ubah "duration" dan "fps".
Ubah seperlunya saja dan HANYA di rentang detik yang disebut. Jawab dengan SATU objek JSON SceneSpec yang valid, tanpa penjelasan.`;
}

export function fixUserText(spec: SceneSpec, issues: ReviewIssue[], ranges: [number, number][]) {
  const { audioUrl: _audio, ...rest } = spec;
  return `SceneSpec sekarang:\n${JSON.stringify(rest)}\n\nMasalah dari QA (per detik):\n${issues
    .map(
      (i) =>
        `- t=${i.t}s: ${i.masalah}${i.saran_perbaikan ? ` → saran: ${i.saran_perbaikan}` : ""}`,
    )
    .join(
      "\n",
    )}\n\nRentang yang boleh diubah (detik): ${ranges.map(([a, b]) => `${a}-${b}`).join(", ")}`;
}

export function parseFixedSpec(text: string): unknown {
  return firstJson(text);
}
