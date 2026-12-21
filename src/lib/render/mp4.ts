// Offline MP4 render: frame by frame through renderAt(i / fps) into a 1080x1920 canvas, each frame a
// VideoFrame for the WebCodecs H.264 encoder, muxed with mp4-muxer. Not a screen recording.
// A keyframe opens every second, and the encoder stays alive between passes, so a later pass can
// re-render only some seconds and stitch them into the same stream.
import * as THREE from "three";
import { ArrayBufferTarget, Muxer } from "mp4-muxer";
import type { Range, SceneSpec } from "../sceneSpec";
import {
  AUDIO_CHANNELS,
  AUDIO_RATE,
  aacSupported,
  decodeAudio,
  encodeAac,
  type EncodedAudio,
} from "./audio";
import { drawCaptions } from "./captions";
import { createSceneRuntime } from "./scene";

export const WIDTH = 1080;
export const HEIGHT = 1920;
export const THUMB_W = 360;
export const THUMB_H = 640;
const CHUNK = 60;

export interface StoredChunk {
  data: Uint8Array;
  type: "key" | "delta";
  timestamp: number;
  duration: number;
}

export interface Progress {
  frame: number;
  total: number;
  /** Seconds left, once there is enough to estimate. */
  eta: number | null;
  stage: "audio" | "video" | "mux";
}

export interface RenderOutput {
  blob: Blob;
  seconds: number;
  width: number;
  height: number;
  fps: number;
  frames: number;
  hasAudio: boolean;
  audioNote: string | null;
  /** One 360x640 picture per whole second, for the contact sheets. */
  thumbs: Map<number, HTMLCanvasElement>;
}

export interface Snapshot {
  frames: (StoredChunk | undefined)[];
  thumbs: Map<number, HTMLCanvasElement>;
  spec: SceneSpec;
  output: RenderOutput;
}

export interface Support {
  ok: boolean;
  reason?: string;
  codec?: string;
}

const CODECS = ["avc1.640028", "avc1.4d0028", "avc1.42e028", "avc1.640033", "avc1.4d0033"];

function videoConfig(codec: string, fps: number): VideoEncoderConfig {
  return {
    codec,
    width: WIDTH,
    height: HEIGHT,
    bitrate: 8_000_000,
    framerate: fps,
    avc: { format: "avc" },
    latencyMode: "quality",
  };
}

export async function checkSupport(fps = 24): Promise<Support> {
  if (typeof window === "undefined") return { ok: false, reason: "Hanya bisa di browser." };
  if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined")
    return {
      ok: false,
      reason:
        "Browser ini belum mendukung WebCodecs (VideoEncoder), jadi MP4 tidak bisa dirender offline. Pakai Chrome/Edge terbaru di Android atau desktop.",
    };
  for (const codec of CODECS) {
    try {
      const r = await VideoEncoder.isConfigSupported(videoConfig(codec, fps));
      if (r.supported) return { ok: true, codec };
    } catch {
      // try the next profile
    }
  }
  return { ok: false, reason: "Encoder H.264 1080×1920 tidak tersedia di perangkat ini." };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const abortError = () => new DOMException("Render dibatalkan.", "AbortError");

export class Mp4Renderer {
  private renderer: THREE.WebGLRenderer | null = null;
  private glCanvas: HTMLCanvasElement | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private encoder: VideoEncoder | null = null;
  private encoderFps = 0;
  private failure: Error | null = null;
  private meta: EncodedVideoChunkMetadata | undefined;
  private frames: (StoredChunk | undefined)[] = [];
  private thumbs = new Map<number, HTMLCanvasElement>();
  private audio: EncodedAudio | null = null;
  private audioKey: string | null = null;
  private audioNote: string | null = null;
  private spec: SceneSpec | null = null;
  private total = 0;

  private setup(codec: string, fps: number) {
    if (!this.renderer) {
      this.glCanvas = document.createElement("canvas");
      this.glCanvas.width = WIDTH;
      this.glCanvas.height = HEIGHT;
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.glCanvas,
        antialias: true,
        preserveDrawingBuffer: true,
      });
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(WIDTH, HEIGHT, false);
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.canvas = document.createElement("canvas");
      this.canvas.width = WIDTH;
      this.canvas.height = HEIGHT;
      this.ctx = this.canvas.getContext("2d");
      if (!this.ctx) throw new Error("Canvas 2D tidak tersedia.");
    }
    if (!this.encoder || this.encoder.state === "closed" || this.encoderFps !== fps) {
      if (this.encoder && this.encoder.state !== "closed") this.encoder.close();
      this.failure = null;
      this.meta = undefined;
      this.encoder = new VideoEncoder({
        output: (chunk, meta) => {
          const data = new Uint8Array(chunk.byteLength);
          chunk.copyTo(data);
          const index = Math.round((chunk.timestamp * this.encoderFps) / 1e6);
          this.frames[index] = {
            data,
            type: chunk.type,
            timestamp: chunk.timestamp,
            duration: chunk.duration ?? Math.round(1e6 / this.encoderFps),
          };
          if (meta?.decoderConfig && !this.meta) this.meta = meta;
        },
        error: (e) => {
          this.failure = new Error(`Encoder video gagal: ${e.message}`);
        },
      });
      this.encoder.configure(videoConfig(codec, fps));
      this.encoderFps = fps;
      return true;
    }
    return false;
  }

  /** A full render: audio (if any), every frame, mux. */
  async renderFull(
    spec: SceneSpec,
    codec: string,
    onProgress: (p: Progress) => void,
    signal: AbortSignal,
  ): Promise<RenderOutput> {
    this.setup(codec, spec.fps);
    this.frames = [];
    this.thumbs = new Map();
    this.spec = spec;
    await this.prepareAudio(spec, onProgress, signal);
    const seconds = Math.max(spec.duration, this.audio?.duration ?? 0);
    this.total = Math.ceil(seconds * spec.fps);
    await this.renderFrames(spec, 0, this.total, onProgress, signal, this.total, 0);
    return this.mux(spec, onProgress);
  }

  /**
   * Re-renders only the given whole-second ranges with a new spec and stitches them into the existing
   * stream. Falls back to a full render when the stream cannot be stitched (timing or audio changed).
   */
  async rerenderRanges(
    spec: SceneSpec,
    ranges: Range[],
    codec: string,
    onProgress: (p: Progress) => void,
    signal: AbortSignal,
  ): Promise<RenderOutput> {
    const prev = this.spec;
    const fresh = this.setup(codec, spec.fps);
    const sameTiming =
      prev &&
      prev.fps === spec.fps &&
      prev.duration === spec.duration &&
      (prev.audioUrl ?? "") === (spec.audioUrl ?? "");
    if (fresh || !sameTiming || this.frames.length === 0)
      return this.renderFull(spec, codec, onProgress, signal);
    this.spec = spec;
    const fps = spec.fps;
    const spans = ranges
      .map(([a, b]) => [a * fps, Math.min(this.total, b * fps)] as const)
      .filter(([a, b]) => b > a);
    const work = spans.reduce((n, [a, b]) => n + (b - a), 0);
    let done = 0;
    for (const [a, b] of spans) {
      await this.renderFrames(spec, a, b, onProgress, signal, work, done);
      done += b - a;
    }
    return this.mux(spec, onProgress);
  }

  snapshot(output: RenderOutput): Snapshot | null {
    if (!this.spec) return null;
    return { frames: [...this.frames], thumbs: new Map(this.thumbs), spec: this.spec, output };
  }

  restore(s: Snapshot) {
    this.frames = [...s.frames];
    this.thumbs = new Map(s.thumbs);
    this.spec = s.spec;
  }

  private async prepareAudio(
    spec: SceneSpec,
    onProgress: (p: Progress) => void,
    signal: AbortSignal,
  ) {
    const key = spec.audioUrl ?? "";
    if (key === this.audioKey) return;
    this.audio = null;
    this.audioNote = null;
    this.audioKey = key;
    if (!spec.audioUrl) return;
    onProgress({ frame: 0, total: 1, eta: null, stage: "audio" });
    if (!(await aacSupported())) {
      this.audioNote = "Browser ini tidak bisa meng-encode AAC, jadi video dirender tanpa suara.";
      return;
    }
    try {
      const buffer = await decodeAudio(spec.audioUrl, signal);
      this.audio = await encodeAac(buffer, signal);
    } catch (e) {
      if (signal.aborted) throw abortError();
      this.audioKey = null;
      throw e instanceof Error ? e : new Error("Audio gagal diproses.");
    }
  }

  private async renderFrames(
    spec: SceneSpec,
    from: number,
    to: number,
    onProgress: (p: Progress) => void,
    signal: AbortSignal,
    work: number,
    offset: number,
  ) {
    const renderer = this.renderer as THREE.WebGLRenderer;
    const ctx = this.ctx as CanvasRenderingContext2D;
    const canvas = this.canvas as HTMLCanvasElement;
    const glCanvas = this.glCanvas as HTMLCanvasElement;
    const encoder = this.encoder as VideoEncoder;
    const fps = spec.fps;
    const runtime = createSceneRuntime(spec);
    const started = performance.now();
    try {
      for (let i = from; i < to; i++) {
        if (signal.aborted) throw abortError();
        if (this.failure) throw this.failure;
        const t = i / fps;
        runtime.renderAt(t);
        renderer.render(runtime.scene, runtime.camera);
        ctx.drawImage(glCanvas, 0, 0, WIDTH, HEIGHT);
        drawCaptions(ctx, spec, t, WIDTH, HEIGHT, runtime.faceRects());
        const frame = new VideoFrame(canvas, {
          timestamp: Math.round((i * 1e6) / fps),
          duration: Math.round(1e6 / fps),
        });
        encoder.encode(frame, { keyFrame: i % fps === 0 || i === from });
        frame.close();
        if (i % fps === 0) this.thumbs.set(i / fps, thumb(canvas));
        while (encoder.encodeQueueSize > 6) await sleep(4);
        const n = offset + (i - from) + 1;
        if ((i - from + 1) % CHUNK === 0 || i === to - 1) {
          const elapsed = (performance.now() - started) / 1000;
          const rate = (i - from + 1) / Math.max(0.001, elapsed);
          onProgress({
            frame: n,
            total: work,
            eta: i - from > 10 ? (work - n) / rate : null,
            stage: "video",
          });
          // Let the page breathe between chunks so phones stay responsive.
          await sleep(0);
        }
      }
      await encoder.flush();
      if (this.failure) throw this.failure;
    } finally {
      runtime.dispose();
    }
  }

  private mux(spec: SceneSpec, onProgress: (p: Progress) => void): RenderOutput {
    onProgress({ frame: this.total, total: this.total, eta: 0, stage: "mux" });
    const frames = this.frames.slice(0, this.total);
    if (frames.some((f) => !f))
      throw new Error("Sebagian frame hilang dari encoder. Coba render ulang.");
    if (!this.meta?.decoderConfig) throw new Error("Encoder tidak mengirim konfigurasi video.");
    const target = new ArrayBufferTarget();
    const audio = this.audio && this.audio.chunks.length ? this.audio : null;
    const muxer = new Muxer({
      target,
      video: { codec: "avc", width: WIDTH, height: HEIGHT, frameRate: spec.fps },
      ...(audio
        ? {
            audio: {
              codec: "aac" as const,
              numberOfChannels: AUDIO_CHANNELS,
              sampleRate: AUDIO_RATE,
            },
          }
        : {}),
      fastStart: "in-memory",
      firstTimestampBehavior: "offset",
    });
    frames.forEach((f, i) => {
      const c = f as StoredChunk;
      // Stitched passes can open with a keyframe of their own; the first frame always carries the config.
      if (i === 0) muxer.addVideoChunkRaw(c.data, c.type, c.timestamp, c.duration, this.meta);
      else muxer.addVideoChunkRaw(c.data, c.type, c.timestamp, c.duration);
    });
    if (audio) {
      const limit = (this.total / spec.fps) * 1e6;
      audio.chunks.forEach((c, i) => {
        if (c.timestamp >= limit) return;
        if (i === 0 && audio.meta)
          muxer.addAudioChunkRaw(c.data, c.type, c.timestamp, c.duration, audio.meta);
        else muxer.addAudioChunkRaw(c.data, c.type, c.timestamp, c.duration);
      });
    }
    muxer.finalize();
    const blob = new Blob([target.buffer], { type: "video/mp4" });
    return {
      blob,
      seconds: this.total / spec.fps,
      width: WIDTH,
      height: HEIGHT,
      fps: spec.fps,
      frames: this.total,
      hasAudio: audio !== null,
      audioNote: this.audioNote,
      thumbs: new Map(this.thumbs),
    };
  }

  dispose() {
    if (this.encoder && this.encoder.state !== "closed") this.encoder.close();
    this.encoder = null;
    this.renderer?.dispose();
    this.renderer?.forceContextLoss();
    this.renderer = null;
    this.frames = [];
    this.thumbs.clear();
    this.audio = null;
  }
}

function thumb(source: HTMLCanvasElement): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = THUMB_W;
  c.height = THUMB_H;
  c.getContext("2d")?.drawImage(source, 0, 0, THUMB_W, THUMB_H);
  return c;
}
