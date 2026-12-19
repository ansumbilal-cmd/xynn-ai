import { describe, expect, it } from "vitest";
import {
  draftStoryboard,
  extractJson,
  findNames,
  normalizeCharacter,
  normalizeScene,
  parseStoryboard,
} from "@/lib/story/storyboard";
import { lineTimings, outputSize, projectDuration } from "@/lib/story/types";
import { sceneAt } from "@/lib/story/engine/player";

const STORY =
  "Pak Burhan diam-diam menggeser patok tanah tetangganya. Pemilik tanah mulai curiga dan mendatangi rumah Pak Burhan.";

describe("story storyboard", () => {
  it("extracts JSON from fenced or chatty model output", () => {
    expect(extractJson('Berikut:\n```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson('ok {"b":[1,2]} selesai')).toEqual({ b: [1, 2] });
  });

  it("normalizes unknown values to safe defaults", () => {
    const s = normalizeScene(
      {
        camera: "drone",
        duration: 99,
        environment: { kind: "mars", time: "noon" },
        lines: [{ speaker: "X", text: "Halo" }],
      },
      0,
      ["X"],
    );
    expect(s.duration).toBeLessThanOrEqual(15);
    expect([
      "wide",
      "dolly-in",
      "orbit",
      "pan",
      "close-up",
      "over-shoulder",
      "tracking",
      "low-angle",
    ]).toContain(s.camera);
    expect(s.environment.kind).toBeTruthy();
    const c = normalizeCharacter({ name: "Bu Sri", skin: "not-a-color" });
    expect(c.name).toBe("Bu Sri");
    expect(c.skin).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it("parses a full model storyboard", () => {
    const sb = parseStoryboard(
      JSON.stringify({
        title: "Patok",
        characters: [{ name: "Pak Burhan" }],
        scenes: [
          {
            title: "Malam",
            actors: [{ name: "Pak Burhan", action: "dig" }],
            lines: [{ speaker: "narrator", text: "Malam itu..." }],
          },
        ],
      }),
    );
    expect(sb.title).toBe("Patok");
    expect(sb.scenes).toHaveLength(1);
    expect(sb.characters[0]!.name).toBe("Pak Burhan");
  });

  it("builds an offline draft with consistent cast", () => {
    expect(findNames(STORY)).toContain("Pak Burhan");
    const sb = draftStoryboard(STORY);
    expect(sb.scenes.length).toBeGreaterThan(0);
    const names = sb.characters.map((c) => c.name);
    for (const s of sb.scenes) for (const a of s.actors) expect(names).toContain(a.characterId);
  });
});

describe("story timing", () => {
  it("maps sizes per aspect", () => {
    expect(outputSize("9:16", 720)).toEqual({ width: 720, height: 1280 });
    expect(outputSize("16:9", 1080)).toEqual({ width: 1920, height: 1080 });
    expect(outputSize("1:1", 720)).toEqual({ width: 720, height: 720 });
  });

  it("finds the scene at a time and splits lines inside the scene", () => {
    const sb = draftStoryboard(STORY);
    const total = projectDuration(sb);
    const first = sb.scenes[0]!;
    expect(sceneAt({ scenes: sb.scenes } as never, 0)!.index).toBe(0);
    expect(sceneAt({ scenes: sb.scenes } as never, total + 5)!.index).toBe(sb.scenes.length - 1);
    for (const t of lineTimings(first)) {
      expect(t.start).toBeGreaterThanOrEqual(0);
      expect(t.end).toBeLessThanOrEqual(first.duration + 1e-6);
    }
  });
});
