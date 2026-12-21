// Audio for the MP4: decode with OfflineAudioContext (resampled to 48 kHz stereo), encode AAC with
// WebCodecs AudioEncoder. Chunks are kept so a partial re-render can be re-muxed without re-encoding audio.
import type { StoredChunk } from "./mp4";

export const AUDIO_RATE = 48_000;
export const AUDIO_CHANNELS = 2;
const AAC: AudioEncoderConfig = {
  codec: "mp4a.40.2",
  sampleRate: AUDIO_RATE,
  numberOfChannels: AUDIO_CHANNELS,
  bitrate: 128_000,
};

export interface EncodedAudio {
  chunks: StoredChunk[];
  meta: EncodedAudioChunkMetadata | undefined;
  duration: number;
}

export async function decodeAudio(url: string, signal?: AbortSignal): Promise<AudioBuffer> {
  const res = await fetch(url, signal ? { signal } : {});
  if (!res.ok) throw new Error(`Audio tidak bisa diunduh (HTTP ${res.status}).`);
  const bytes = await res.arrayBuffer();
  const probe = new OfflineAudioContext(AUDIO_CHANNELS, AUDIO_RATE, AUDIO_RATE);
  let decoded: AudioBuffer;
  try {
    decoded = await probe.decodeAudioData(bytes);
  } catch {
    throw new Error("File audio tidak bisa dibaca. Pakai MP3, WAV, M4A atau OGG.");
  }
  // Resample and up/down-mix to exactly 48 kHz stereo.
  const length = Math.max(1, Math.ceil(decoded.duration * AUDIO_RATE));
  const ctx = new OfflineAudioContext(AUDIO_CHANNELS, length, AUDIO_RATE);
  const src = ctx.createBufferSource();
  src.buffer = decoded;
  src.connect(ctx.destination);
  src.start();
  return ctx.startRendering();
}

export async function aacSupported(): Promise<boolean> {
  if (typeof AudioEncoder === "undefined") return false;
  try {
    return (await AudioEncoder.isConfigSupported(AAC)).supported === true;
  } catch {
    return false;
  }
}

export async function encodeAac(buffer: AudioBuffer, signal: AbortSignal): Promise<EncodedAudio> {
  const chunks: StoredChunk[] = [];
  let meta: EncodedAudioChunkMetadata | undefined;
  let failure: Error | null = null;
  const encoder = new AudioEncoder({
    output: (chunk, m) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      chunks.push({
        data,
        type: chunk.type,
        timestamp: chunk.timestamp,
        duration: chunk.duration ?? 0,
      });
      if (m?.decoderConfig && !meta) meta = m;
    },
    error: (e) => {
      failure = new Error(`Encoder audio gagal: ${e.message}`);
    },
  });
  encoder.configure(AAC);
  const step = 4800;
  const left = buffer.getChannelData(0);
  const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;
  try {
    for (let offset = 0; offset < buffer.length; offset += step) {
      if (signal.aborted) throw new DOMException("Dibatalkan", "AbortError");
      if (failure) throw failure;
      const frames = Math.min(step, buffer.length - offset);
      const planar = new Float32Array(frames * 2);
      planar.set(left.subarray(offset, offset + frames), 0);
      planar.set(right.subarray(offset, offset + frames), frames);
      const data = new AudioData({
        format: "f32-planar",
        sampleRate: AUDIO_RATE,
        numberOfFrames: frames,
        numberOfChannels: 2,
        timestamp: Math.round((offset * 1e6) / AUDIO_RATE),
        data: planar,
      });
      encoder.encode(data);
      data.close();
      if (encoder.encodeQueueSize > 20) await new Promise((r) => setTimeout(r, 0));
    }
    await encoder.flush();
    if (failure) throw failure;
  } finally {
    if (encoder.state !== "closed") encoder.close();
  }
  return { chunks, meta, duration: buffer.duration };
}
