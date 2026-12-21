// Fallback when WebCodecs is missing: plays renderAt(t) in real time on a 1080x1920 canvas and records it
// with MediaRecorder as WebM. Timing comes from the frame index; the wall clock only paces the recording.
import * as THREE from "three";
import type { SceneSpec } from "../sceneSpec";
import { decodeAudio } from "./audio";
import { drawCaptions } from "./captions";
import { HEIGHT, WIDTH, type Progress } from "./mp4";
import { createSceneRuntime } from "./scene";

export function webmSupported(): boolean {
  return (
    typeof MediaRecorder !== "undefined" &&
    typeof HTMLCanvasElement.prototype.captureStream === "function"
  );
}

export async function recordWebm(
  spec: SceneSpec,
  onProgress: (p: Progress) => void,
  signal: AbortSignal,
): Promise<{ blob: Blob; seconds: number }> {
  if (!webmSupported())
    throw new Error("Browser ini juga tidak bisa merekam video (MediaRecorder tidak ada).");
  const mime = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"].find(
    (m) => MediaRecorder.isTypeSupported(m),
  );
  if (!mime) throw new Error("Format WebM tidak didukung di browser ini.");
  const gl = document.createElement("canvas");
  gl.width = WIDTH;
  gl.height = HEIGHT;
  const out = document.createElement("canvas");
  out.width = WIDTH;
  out.height = HEIGHT;
  const ctx = out.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D tidak tersedia.");
  const renderer = new THREE.WebGLRenderer({
    canvas: gl,
    antialias: true,
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(1);
  renderer.setSize(WIDTH, HEIGHT, false);
  renderer.shadowMap.enabled = true;
  const runtime = createSceneRuntime(spec);
  let audioCtx: AudioContext | null = null;
  try {
    const stream = out.captureStream(spec.fps);
    let seconds = spec.duration;
    let source: AudioBufferSourceNode | null = null;
    if (spec.audioUrl) {
      const buffer = await decodeAudio(spec.audioUrl, signal);
      seconds = Math.max(seconds, buffer.duration);
      audioCtx = new AudioContext();
      const dest = audioCtx.createMediaStreamDestination();
      source = audioCtx.createBufferSource();
      source.buffer = buffer;
      source.connect(dest);
      for (const track of dest.stream.getAudioTracks()) stream.addTrack(track);
    }
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 });
    const parts: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
    const stopped = new Promise<void>((resolve) => (rec.onstop = () => resolve()));
    const total = Math.ceil(seconds * spec.fps);
    rec.start(500);
    source?.start();
    const start = performance.now();
    for (let i = 0; i < total; i++) {
      if (signal.aborted) {
        rec.stop();
        throw new DOMException("Render dibatalkan.", "AbortError");
      }
      const t = i / spec.fps;
      runtime.renderAt(t);
      renderer.render(runtime.scene, runtime.camera);
      ctx.drawImage(gl, 0, 0);
      drawCaptions(ctx, spec, t, WIDTH, HEIGHT, runtime.faceRects());
      const wait = start + t * 1000 - performance.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      if (i % spec.fps === 0)
        onProgress({ frame: i, total, eta: (total - i) / spec.fps, stage: "video" });
    }
    rec.stop();
    await stopped;
    return { blob: new Blob(parts, { type: "video/webm" }), seconds };
  } finally {
    runtime.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    void audioCtx?.close();
  }
}
