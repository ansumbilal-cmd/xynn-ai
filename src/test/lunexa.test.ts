import { describe, expect, it, vi } from "vitest";

vi.mock("@lovable.dev/ai-gateway", () => ({
  GatewayError: class extends Error {},
  listModels: vi.fn(async () => ({
    object: "list",
    data: [
      { id: "google/gemini-3.1-flash-lite", supported_surfaces: ["chat-completions"] },
      { id: "google/gemini-3.8-flash", supported_surfaces: ["chat-completions"] },
      { id: "google/gemini-4-hydrogen", supported_surfaces: ["chat-completions"] },
    ],
  })),
}));

import { getMode, getModel, LUNEXA_STEPS, MODEL_IDS, OPEN_MODELS } from "@/lib/catalog";
import {
  animationCommands,
  completedFiles,
  lunexaActive,
  lunexaSection,
  missingSkills,
  narrationText,
  parseNarrations,
  sheetReady,
} from "@/lib/lunexa";
import {
  buildCandidates,
  DirectGoogleError,
  FALLBACK_PRIORITY,
  LUNEXA_ROUTE,
  newRoute,
  withFallback,
} from "@/lib/model-registry";
import { reduceEvents } from "@/lib/run";
import { buildPreviewDoc } from "@/lib/preview";

describe("Lunexa 2.2 catalog", () => {
  it("is registered as specified", () => {
    const m = getModel("lunexa")!;
    expect(m).toMatchObject({
      name: "Lunexa 2.2",
      vendor: "XYNN Core",
      slug: "xynn/lunexa-2.2",
      plan: "Free",
      defaultMode: "fast",
      strengths: [
        "3D Story & Animation",
        "Audio-to-Scene Slicer",
        "Test Render sheet.1",
        "Tanpa Limit Kuota",
      ],
    });
    expect(getMode("lunexa", "auto")?.cost).toBe(3);
    expect(getMode("lunexa", "fast")?.cost).toBe(2);
    expect(getMode("lunexa", "thinking")?.cost).toBe(4);
    expect(MODEL_IDS).toContain("lunexa");
    expect(OPEN_MODELS).toEqual(["lunexa"]);
  });
  it("keeps the existing models", () => {
    for (const id of ["astra", "gemini", "sonnet", "opus"]) expect(getModel(id)).toBeDefined();
  });
});

describe("Lunexa route", () => {
  it("starts on Gemini 3.1 Flash Lite and does not change other models' fallback", () => {
    expect(LUNEXA_ROUTE[0]).toBe("google/gemini-3.1-flash-lite");
    expect(FALLBACK_PRIORITY[0]).toBe("google/gemini-3.8-flash");
    const ids = buildCandidates(LUNEXA_ROUTE[0], false, new Set(), true, LUNEXA_ROUTE).map(
      (c) => c.model,
    );
    expect(ids).toEqual([...LUNEXA_ROUTE]);
  });
  it("moves to the next model on 429, then waits and retries when all are busy", async () => {
    const route = newRoute(LUNEXA_ROUTE[0], () => {}, true, {
      priority: LUNEXA_ROUTE,
      busyRetries: 1,
    });
    const tried: string[] = [];
    let calls = 0;
    const waits: number[] = [];
    await withFallback(
      route,
      false,
      async (c) => {
        tried.push(c.model);
        calls++;
        if (calls <= LUNEXA_ROUTE.length) throw new DirectGoogleError(429, "RESOURCE_EXHAUSTED");
        return c.apiModel;
      },
      () => false,
      async (ms) => void waits.push(ms),
    );
    expect(tried.slice(0, 3)).toEqual([...LUNEXA_ROUTE]);
    expect(waits.length).toBe(1);
    expect(route.actual).toBe(LUNEXA_ROUTE[0]);
  });
});

describe("Lunexa pipeline helpers", () => {
  it("detects animation slash skills", () => {
    expect(animationCommands("buat /roblox cerita dan /sims")).toEqual(["roblox", "sims"]);
    expect(lunexaActive("gemini", "pakai /garis-pustaka ya")).toBe(true);
    expect(lunexaActive("gemini", "buat landing page /tentang")).toBe(false);
    expect(lunexaActive("lunexa", "apa saja")).toBe(true);
    expect(missingSkills("/sims /roblox /garis-pustaka", ["Garis Pustaka"])).toEqual(["sims"]);
  });
  it("round-trips the audio slices through the prompt", () => {
    const text = narrationText("narasi.mp3", 7.5, [
      { index: 0, start: 0, end: 3.2, duration: 3.2 },
      { index: 1, start: 3.9, end: 7.5, duration: 3.6 },
    ]);
    const [n] = parseNarrations(`buat cerita\n\n=== LAMPIRAN: narasi.mp3 ===\n${text}`);
    expect(n?.name).toBe("narasi.mp3");
    expect(n?.segments.map((s) => s.duration)).toEqual([3.2, 3.6]);
    expect(lunexaSection([n!], null)).toContain("Adegan 2: audio 3.90-7.50");
    expect(lunexaSection([], null)).toContain('"id-ID"');
  });
  it("knows when sheet.1 can be drawn", () => {
    const partial =
      "=== FILE: index.html ===\n<html></html>\n=== END FILE ===\n=== FILE: scene.js ===\nconst a=1;\n=== END FILE ===\n=== FILE: story.js ===\nconst b";
    const done = completedFiles(partial);
    expect(done.map((f) => f.path)).toEqual(["index.html", "scene.js"]);
    expect(sheetReady(done)).toBe(true);
    expect(sheetReady(done.slice(0, 1))).toBe(false);
  });
  it("folds the four steps into the run view", () => {
    const view = reduceEvents([
      { type: "lunexa", step: 1, text: LUNEXA_STEPS[1] },
      { type: "lunexa", step: 1, text: LUNEXA_STEPS[1], detail: "Skill dibaca" },
      { type: "lunexa", step: 2, text: LUNEXA_STEPS[2] },
    ]);
    expect(view.lunexa).toEqual([
      { step: 1, text: "[1/4] Membaca instruksi skill animasi...", detail: "Skill dibaca" },
      { step: 2, text: "[2/4] Memotong narasi audio MP3 & memetakan adegan..." },
    ]);
  });
  it("puts the narration and snapshot bridges in the preview", () => {
    const doc = buildPreviewDoc([
      { path: "index.html", content: "<html><head></head><body><canvas></canvas></body></html>" },
    ])!;
    expect(doc).toContain("window.xynnNarration");
    expect(doc).toContain("xynn-snapshot");
  });
});
