import { describe, expect, it } from "vitest";
import {
  MEMORY_HEADER,
  MEMORY_PROMPT_CHARS,
  formatMemories,
  parseExtraction,
  sameMemory,
  worthExtracting,
} from "@/lib/memory";
import { filterCommands } from "@/lib/run";

describe("project memory", () => {
  it("formats recalled memories as one short block", () => {
    const block = formatMemories([
      { kind: "architecture", summary: "Menggunakan Three.js r128 dengan rasio vertikal 9:16." },
      {
        kind: "bugfix",
        summary: "Jangan load Three ganda di head untuk mencegah 'THREE is not defined'.",
      },
    ]);
    expect(block).toBe(
      `${MEMORY_HEADER}\n- [architecture]: Menggunakan Three.js r128 dengan rasio vertikal 9:16.\n- [bugfix]: Jangan load Three ganda di head untuk mencegah 'THREE is not defined'.`,
    );
    expect(formatMemories([])).toBe("");
  });

  it("keeps the block inside the token budget", () => {
    const many = Array.from({ length: 30 }, (_, i) => ({
      kind: "decision" as const,
      summary: `Keputusan nomor ${i} `.repeat(10),
    }));
    expect(formatMemories(many).length).toBeLessThanOrEqual(MEMORY_PROMPT_CHARS);
  });

  it("reads one memory line and ignores chatter", () => {
    expect(
      parseExtraction("preference: Karakter bergaya Garis Pustaka dengan senter dramatis."),
    ).toEqual({
      kind: "preference",
      summary: "Karakter bergaya Garis Pustaka dengan senter dramatis.",
    });
    expect(parseExtraction("[bugfix]: Import THREE di modul, bukan via script ganda.")?.kind).toBe(
      "bugfix",
    );
    expect(parseExtraction("NONE")).toBeNull();
    expect(parseExtraction("Tidak ada yang perlu diingat.")).toBeNull();
    expect(parseExtraction("decision: ok")).toBeNull();
    expect(parseExtraction(`architecture: ${"x".repeat(500)}`)!.summary.length).toBeLessThanOrEqual(
      220,
    );
  });

  it("spots duplicates and skips small talk", () => {
    expect(sameMemory("Pakai tema gelap!", "pakai tema  gelap")).toBe(true);
    expect(worthExtracting("chat", "makasih ya", "Sama-sama!")).toBe(false);
    expect(worthExtracting("chat", "Selalu pakai rasio 9:16 untuk game ini", "Siap.")).toBe(true);
    expect(worthExtracting("build", "ok", "Build selesai")).toBe(true);
  });

  it("offers /mem and /mem-clear in the slash menu", () => {
    expect(filterCommands("mem").map((c) => c.id)).toEqual(["mem", "mem-clear"]);
  });
});
