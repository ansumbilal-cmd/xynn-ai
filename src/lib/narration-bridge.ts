// Answers a preview's window.xynnNarration() request with the narration kept on this device (or null).
import { loadNarration } from "./narration-store";

export async function answerNarration(win: Window, userId: string | null, projectId: string) {
  const n = userId ? await loadNarration(userId, projectId) : null;
  if (!n) {
    win.postMessage({ type: "xynn-narration", buffer: null }, "*");
    return;
  }
  const buffer = await n.blob.arrayBuffer();
  win.postMessage({ type: "xynn-narration", buffer, mime: n.type, segments: n.segments }, "*");
}
