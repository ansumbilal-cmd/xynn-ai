// Animation Studio review on the server: contact sheets go to a Gemini vision model and SceneSpec fixes to
// the text model, through the same model layer, credits and refunds as 3D Story Studio. No key leaves here.
import { normalizeSceneSpec, type SceneSpec } from "../sceneSpec";
import { StoryError, runStoryModel } from "../story.server";
import {
  QA_PROMPT,
  fixSystem,
  fixUserText,
  parseFixedSpec,
  parseSheetReview,
  qaUserText,
  type ReviewIssue,
  type SheetReview,
} from "./prompts";

export { StoryError as ReviewError };

export async function reviewSheet(
  userId: string,
  input: { sheet: number; seconds: number[]; image: string },
): Promise<SheetReview & { model: string; balance: number }> {
  const res = await runStoryModel(
    userId,
    "gemini",
    `Animation Studio · review sheet ${input.sheet}`,
    QA_PROMPT,
    () => QA_PROMPT,
    qaUserText(input.sheet, input.seconds),
    [input.image],
  );
  try {
    return {
      ...parseSheetReview(res.text, input.sheet, input.seconds),
      model: res.model,
      balance: res.balance,
    };
  } catch {
    throw new StoryError(
      `Jawaban ${res.model} untuk sheet ${input.sheet} bukan JSON yang valid. Coba review lagi.`,
    );
  }
}

export async function fixScene(
  userId: string,
  input: { spec: SceneSpec; issues: ReviewIssue[]; ranges: [number, number][] },
): Promise<{ spec: SceneSpec; warnings: string[]; model: string; balance: number }> {
  const res = await runStoryModel(
    userId,
    "gemini",
    "Animation Studio · perbaiki otomatis",
    input.issues.map((i) => i.masalah).join(" "),
    () => fixSystem(),
    fixUserText(input.spec, input.issues, input.ranges),
  );
  try {
    const { spec, warnings } = normalizeSceneSpec(parseFixedSpec(res.text));
    // Timing and audio stay the user's: only the content of the scene may change.
    spec.duration = input.spec.duration;
    spec.fps = input.spec.fps;
    if (input.spec.audioUrl) spec.audioUrl = input.spec.audioUrl;
    else delete spec.audioUrl;
    return { spec, warnings, model: res.model, balance: res.balance };
  } catch (e) {
    throw new StoryError(
      `Jawaban ${res.model} bukan SceneSpec yang valid (${e instanceof Error ? e.message : "format salah"}). Coba lagi.`,
    );
  }
}
