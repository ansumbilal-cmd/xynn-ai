// Smart Audio Slicer: cuts one long narration/dialogue recording into per-scene clips at its pauses.
// Runs fully in the browser (Web Audio API); the audio never leaves the device.

export interface AudioSegment {
  index: number;
  startTime: number;
  endTime: number;
  duration: number; // seconds
  blob: Blob; // audio/wav clip
}

export interface SliceOptions {
  /** Shortest pause (ms) that counts as a cut between two parts. Default 500. */
  minSilenceMs?: number;
  /** RMS volume under which a window is silent (0..1). Default 0.015, raised automatically for noisy recordings. */
  threshold?: number;
  /** Analysis window (ms). Default 50. */
  windowMs?: number;
  /** Parts shorter than this (ms) are joined to their neighbour (a cough, a breath). Default 600. */
  minSegmentMs?: number;
  /** Most parts to return; the closest parts are joined beyond this. Default 40. */
  maxSegments?: number;
  /** Fade-in/out on every cut (ms), against clicks and pops. Default 20. */
  fadeMs?: number;
  /** Quiet kept before and after the speech in each part (ms). Default 150. */
  padMs?: number;
  /** Longest accepted recording (seconds). Default 900 (15 minutes). */
  maxDurationSec?: number;
}

type Ctor = typeof AudioContext;

async function decode(file: Blob): Promise<AudioBuffer> {
  const w = window as unknown as { AudioContext?: Ctor; webkitAudioContext?: Ctor };
  const C = w.AudioContext ?? w.webkitAudioContext;
  if (!C)
    throw new Error(
      "Browser ini tidak mendukung Web Audio. Coba pakai Chrome atau Safari terbaru.",
    );
  const ctx = new C();
  try {
    const data = await file.arrayBuffer();
    return await new Promise<AudioBuffer>((resolve, reject) => {
      // Callback form as well, for older Safari.
      const p = ctx.decodeAudioData(data, resolve, () =>
        reject(new Error("File audio tidak bisa dibaca. Coba format MP3, WAV atau M4A.")),
      );
      if (p && typeof p.then === "function") p.then(resolve, () => undefined);
    });
  } finally {
    void ctx.close().catch(() => undefined);
  }
}

/** RMS volume of each analysis window, over all channels. */
function rmsWindows(buffer: AudioBuffer, win: number): Float32Array {
  const n = Math.ceil(buffer.length / win);
  const out = new Float32Array(n);
  const chans = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
  for (let w = 0; w < n; w++) {
    const a = w * win;
    const b = Math.min(buffer.length, a + win);
    let sum = 0;
    for (const ch of chans) for (let i = a; i < b; i++) sum += ch[i]! * ch[i]!;
    out[w] = Math.sqrt(sum / Math.max(1, (b - a) * chans.length));
  }
  return out;
}

function percentile(values: Float32Array, p: number): number {
  const s = Array.from(values).sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.max(0, Math.floor(s.length * p)))] ?? 0;
}

/** Copy [start, end) samples into a new buffer with short linear fades at both ends. */
function cut(buffer: AudioBuffer, start: number, end: number, fade: number): AudioBuffer {
  const length = Math.max(1, end - start);
  const ctx = new OfflineAudioContext(buffer.numberOfChannels, length, buffer.sampleRate);
  const out = ctx.createBuffer(buffer.numberOfChannels, length, buffer.sampleRate);
  const f = Math.min(fade, Math.floor(length / 2));
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const src = buffer.getChannelData(c).subarray(start, end);
    const dst = out.getChannelData(c);
    dst.set(src);
    for (let i = 0; i < f; i++) {
      const g = i / f;
      dst[i]! *= g;
      dst[length - 1 - i]! *= g;
    }
  }
  return out;
}

/**
 * Split an audio file at its pauses. Each returned part is one spoken passage, ready to be one scene's voice.
 * A recording without pauses comes back as a single part.
 */
export async function sliceAudioBySilence(
  file: File | Blob,
  options: SliceOptions = {},
): Promise<AudioSegment[]> {
  const buffer = await decode(file);
  const sr = buffer.sampleRate;
  const maxDur = options.maxDurationSec ?? 900;
  if (buffer.duration > maxDur)
    throw new Error(
      `Audio terlalu panjang (${Math.round(buffer.duration / 60)} menit). Maksimal ${Math.round(maxDur / 60)} menit.`,
    );
  if (buffer.duration < 0.2) throw new Error("Audio terlalu pendek atau kosong.");

  const winMs = options.windowMs ?? 50;
  const win = Math.max(1, Math.round((sr * winMs) / 1000));
  const rms = rmsWindows(buffer, win);
  const peak = percentile(rms, 0.98);
  if (peak < 0.002) throw new Error("Audio ini hampir tidak bersuara.");

  // Noisy recordings never drop under 0.015; follow their noise floor unless a threshold was given.
  let threshold = options.threshold ?? 0.015;
  if (options.threshold === undefined) {
    const floor = percentile(rms, 0.1);
    threshold = Math.min(Math.max(threshold, floor * 2), peak * 0.35);
  }

  const minSilence = Math.max(1, Math.round((options.minSilenceMs ?? 500) / winMs));
  const minSeg = Math.round((options.minSegmentMs ?? 600) / winMs);
  const maxSegments = Math.max(1, options.maxSegments ?? 40);

  // Speech regions (in windows): runs between pauses of at least minSilence windows.
  let regions: { a: number; b: number }[] = [];
  let start = -1;
  let quiet = 0;
  for (let w = 0; w < rms.length; w++) {
    if (rms[w]! >= threshold) {
      if (start < 0) start = w;
      quiet = 0;
    } else if (start >= 0) {
      quiet++;
      if (quiet >= minSilence) {
        regions.push({ a: start, b: w - quiet + 1 });
        start = -1;
        quiet = 0;
      }
    }
  }
  if (start >= 0) regions.push({ a: start, b: rms.length - quiet });
  if (!regions.length) regions = [{ a: 0, b: rms.length }];

  // Join tiny parts to the nearer neighbour.
  for (let i = 0; i < regions.length && regions.length > 1;) {
    const r = regions[i]!;
    if (r.b - r.a >= minSeg) {
      i++;
      continue;
    }
    const prevGap = i > 0 ? r.a - regions[i - 1]!.b : Infinity;
    const nextGap = i < regions.length - 1 ? regions[i + 1]!.a - r.b : Infinity;
    if (prevGap <= nextGap) {
      regions[i - 1]!.b = r.b;
      regions.splice(i, 1);
    } else {
      regions[i + 1]!.a = r.a;
      regions.splice(i, 1);
    }
  }
  // Too many parts: join across the shortest pauses first.
  while (regions.length > maxSegments) {
    let best = 1;
    for (let i = 2; i < regions.length; i++)
      if (regions[i]!.a - regions[i - 1]!.b < regions[best]!.a - regions[best - 1]!.b) best = i;
    regions[best - 1]!.b = regions[best]!.b;
    regions.splice(best, 1);
  }

  const pad = Math.round((sr * (options.padMs ?? 150)) / 1000);
  const fade = Math.round((sr * (options.fadeMs ?? 20)) / 1000);
  return regions.map((r, i) => {
    // Padding never reaches past the middle of the pause to the neighbouring part.
    const prevEnd = i > 0 ? regions[i - 1]!.b * win : 0;
    const nextStart = i < regions.length - 1 ? regions[i + 1]!.a * win : buffer.length;
    const s0 = r.a * win;
    const e0 = Math.min(buffer.length, r.b * win);
    const s = Math.max(i > 0 ? Math.floor((prevEnd + s0) / 2) : 0, s0 - pad);
    const e = Math.min(
      i < regions.length - 1 ? Math.ceil((e0 + nextStart) / 2) : buffer.length,
      e0 + pad,
    );
    const part = cut(buffer, s, e, fade);
    return {
      index: i,
      startTime: s / sr,
      endTime: e / sr,
      duration: (e - s) / sr,
      blob: audioBufferToWav(part),
    };
  });
}

/** Read an audio file's length in seconds through the browser's media element (no full decode). */
export function audioDuration(file: Blob): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const a = new Audio();
    a.preload = "metadata";
    const done = (fn: () => void) => {
      URL.revokeObjectURL(url);
      fn();
    };
    a.onloadedmetadata = () =>
      done(() => (Number.isFinite(a.duration) ? resolve(a.duration) : reject(new Error("durasi"))));
    a.onerror = () => done(() => reject(new Error("Audio tidak bisa dibaca.")));
    a.src = url;
  });
}

/** 16-bit PCM WAV, playable everywhere and decodable by the Story Studio audio engine. */
export function audioBufferToWav(buffer: AudioBuffer): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const format = 1; // PCM
  const bitDepth = 16;
  const bytesPerSample = bitDepth / 8;
  const blockAlign = numChannels * bytesPerSample;

  const length = buffer.length * blockAlign;
  const headerLength = 44;
  const out = new DataView(new ArrayBuffer(headerLength + length));

  function writeString(offset: number, str: string) {
    for (let i = 0; i < str.length; i++) out.setUint8(offset + i, str.charCodeAt(i));
  }

  writeString(0, "RIFF");
  out.setUint32(4, 36 + length, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  out.setUint32(16, 16, true);
  out.setUint16(20, format, true);
  out.setUint16(22, numChannels, true);
  out.setUint32(24, sampleRate, true);
  out.setUint32(28, sampleRate * blockAlign, true);
  out.setUint16(32, blockAlign, true);
  out.setUint16(34, bitDepth, true);
  writeString(36, "data");
  out.setUint32(40, length, true);

  // Interleave channel samples
  let offset = 44;
  const channels: Float32Array[] = [];
  for (let i = 0; i < numChannels; i++) channels.push(buffer.getChannelData(i));
  for (let i = 0; i < buffer.length; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channels[ch]![i]!));
      out.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([out.buffer], { type: "audio/wav" });
}
