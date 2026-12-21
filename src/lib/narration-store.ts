// The narration MP3 a Lunexa build uses stays on this device: IndexedDB (storyDb assets), one per project.
// The workspace preview asks for it and gets the bytes over postMessage; nothing is uploaded.
import type { NarrationSegment } from "./lunexa";
import { storyDb } from "./story/db";

export interface StoredNarration {
  name: string;
  type: string;
  blob: Blob;
  segments: NarrationSegment[];
}

const key = (projectId: string) => `narration:${projectId}`;
const metaKey = (projectId: string) => `narration-meta:${projectId}`;

export async function saveNarration(userId: string, projectId: string, n: StoredNarration) {
  const now = Date.now();
  await storyDb.putAsset(userId, {
    key: key(projectId),
    name: n.name,
    type: n.type,
    blob: n.blob,
    createdAt: now,
  });
  await storyDb.putAsset(userId, {
    key: metaKey(projectId),
    name: `${n.name}.json`,
    type: "application/json",
    blob: new Blob([JSON.stringify(n.segments)], { type: "application/json" }),
    createdAt: now,
  });
}

export async function loadNarration(
  userId: string,
  projectId: string,
): Promise<StoredNarration | null> {
  try {
    const [audio, meta] = await Promise.all([
      storyDb.getAsset(userId, key(projectId)),
      storyDb.getAsset(userId, metaKey(projectId)),
    ]);
    if (!audio) return null;
    const segments = meta ? (JSON.parse(await meta.blob.text()) as NarrationSegment[]) : [];
    return { name: audio.name, type: audio.type, blob: audio.blob, segments };
  } catch {
    return null;
  }
}
