// Audio files in chat: the AI gets each file's name and length as text, not the sound itself.
import { audioDuration } from "@/lib/story/audio-slicer";

const AUDIO_EXT = /\.(mp3|wav|m4a|aac|ogg|oga|opus|flac|weba)$/i;
export const isAudioFile = (f: File) => f.type.startsWith("audio/") || AUDIO_EXT.test(f.name);

/** Read an audio file's length and turn it into an attachment the AI can see as text. */
export async function audioAttachment(
  f: File,
  name: string,
): Promise<{ name: string; content: string; audio: number }> {
  let secs = 0;
  try {
    secs = Math.round(await audioDuration(f));
  } catch {
    secs = 0;
  }
  const len = secs ? `${secs} detik` : "durasi tidak terbaca";
  return {
    name,
    audio: secs,
    content: `[🎵 Audio: ${name} (${len})]\nPengguna melampirkan file audio ini (${f.type || "audio"}, ${(f.size / 1024 / 1024).toFixed(1)} MB). Isi suaranya tidak ikut terkirim, hanya nama dan durasinya.`,
  };
}
