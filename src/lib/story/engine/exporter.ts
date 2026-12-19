// Export: records the composited canvas + the audio graph with MediaRecorder while the film plays in real
// time. MP4 (H.264/AAC) when the browser can encode it; otherwise WebM, and the UI says so.
import type { StoryAudio } from "./audio";
import type { StoryPlayer } from "./player";
import type { StoryProject } from "../types";

const MIMES = [
  "video/mp4;codecs=avc1.640028,mp4a.40.2",
  "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
  "video/mp4;codecs=avc1,mp4a",
  "video/mp4;codecs=avc1,opus",
  "video/mp4",
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/webm",
];

export function pickMime(): { mime: string; mp4: boolean } | null {
  if (typeof MediaRecorder === "undefined") return null;
  const mime = MIMES.find((m) => MediaRecorder.isTypeSupported(m));
  return mime ? { mime, mp4: mime.startsWith("video/mp4") } : null;
}

export async function exportVideo(
  player: StoryPlayer,
  audio: StoryAudio,
  canvas: HTMLCanvasElement,
  project: StoryProject,
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
): Promise<{ blob: Blob; mp4: boolean; ext: string }> {
  const picked = pickMime();
  if (!picked)
    throw new Error(
      "Browser ini tidak bisa merekam video (MediaRecorder tidak tersedia). Coba Chrome atau Safari terbaru.",
    );
  if (!("captureStream" in canvas)) throw new Error("Browser ini tidak bisa merekam kanvas.");
  player.setQuality(1);
  player.setProject(project);
  player.prebuild();
  player.renderAt(0);
  const video = canvas.captureStream(30);
  const tracks = [...video.getVideoTracks(), ...audio.stream.stream.getAudioTracks()];
  const stream = new MediaStream(tracks);
  const bits = project.resolution === 1080 ? 10_000_000 : 5_000_000;
  const rec = new MediaRecorder(stream, {
    mimeType: picked.mime,
    videoBitsPerSecond: bits,
    audioBitsPerSecond: 160_000,
  });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const done = new Promise<void>((resolve, reject) => {
    rec.onstop = () => resolve();
    rec.onerror = () => reject(new Error("Perekaman video gagal di browser ini."));
  });
  const total = player.duration;
  const clock = await audio.start(project, 0, true);
  rec.start(500);
  await new Promise<void>((resolve, reject) => {
    const abort = () => {
      player.stop();
      reject(new DOMException("Dibatalkan", "AbortError"));
    };
    signal.addEventListener("abort", abort, { once: true });
    player.play(
      0,
      clock,
      (T) => onProgress(Math.min(1, T / total)),
      () => {
        signal.removeEventListener("abort", abort);
        setTimeout(resolve, 300);
      },
    );
  }).finally(() => {
    audio.stop();
    if (rec.state !== "inactive") rec.stop();
    video.getTracks().forEach((t) => t.stop());
  });
  await done;
  const type = picked.mime.split(";")[0] ?? "video/webm";
  return { blob: new Blob(chunks, { type }), mp4: picked.mp4, ext: picked.mp4 ? "mp4" : "webm" };
}
