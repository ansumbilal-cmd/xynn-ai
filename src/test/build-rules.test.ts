import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
vi.mock("@lovable.dev/ai-gateway", () => ({ GatewayError: class extends Error {}, streamResponse: vi.fn(), streamChatCompletion: vi.fn() }));

import { detectIssues, parseFiles } from "@/lib/build.server";
import { MODELS, getMode } from "@/lib/catalog";

describe("build modes", () => {
  it("offers Auto, Fast, Thinking and Agent for GPT-6 Astra", () => {
    expect(MODELS.find((m) => m.id === "astra")?.modes.map((m) => m.id)).toEqual(["auto", "fast", "thinking", "agent"]);
  });
  it("does not offer Agent mode for Gemini", () => {
    expect(getMode("gemini", "agent")).toBeUndefined();
  });
});

describe("file parsing and error detection", () => {
  it("reads file blocks and rejects unsafe paths", () => {
    const files = parseFiles("=== FILE: index.html ===\n<html></html>\n=== END FILE ===\n=== FILE: ../x.js ===\n1\n=== END FILE ===");
    expect(files.map((f) => f.path)).toEqual(["index.html"]);
  });
  it("reports a missing index.html and a missing referenced script", () => {
    expect(detectIssues([{ path: "a.css", content: "a{}" }], "web").join(" ")).toContain("Halaman utama tidak ada");
    const issues = detectIssues([{ path: "index.html", content: '<html><body><script src="script.js"></script></body></html>' }], "web");
    expect(issues.join(" ")).toContain("script.js");
  });
  it("passes a consistent project", () => {
    expect(detectIssues([{ path: "index.html", content: "<html><body><style>a{}</style></body></html>" }], "web")).toEqual([]);
  });
});

import { gameToolFor } from "@/lib/catalog";
import { reduceEvents } from "@/lib/run";

describe("2D or 3D follows the request", () => {
  it("builds 2D when the request says 2D even if the 3D tool was picked", () => {
    expect(gameToolFor("game-3d", "Buatkan saya game mobil 2d", false)).toBe("game-2d");
  });
  it("builds 3D when the request says 3D even if the 2D tool was picked", () => {
    expect(gameToolFor("game-2d", "bikin game balap 3D", false)).toBe("game-3d");
  });
  it("keeps the picked tool when the request names no dimension", () => {
    expect(gameToolFor("game-3d", "Buatkan saya game mobil", false)).toBe("game-3d");
  });
  it("keeps an existing project unless the request asks to convert it", () => {
    expect(gameToolFor("game-3d", "tambahkan peta mini 2d", true)).toBe("game-3d");
    expect(gameToolFor("game-3d", "ubah jadi game 2d", true)).toBe("game-2d");
  });
  it("treats a new website project as a game when the request is plainly a game", () => {
    expect(gameToolFor("website-builder", "Buatkan saya game 2d assassin creed", false)).toBe("game-2d");
    expect(gameToolFor("website-builder", "bikin game balap 3D", false)).toBe("game-3d");
    expect(gameToolFor("website-builder", "tambahkan mini game", true)).toBe("website-builder");
  });
  it("leaves non-game tools alone", () => {
    expect(gameToolFor("website-builder", "website game 2d", false)).toBe("website-builder");
  });
});

describe("restoring a run from its saved events", () => {
  it("rebuilds stages and written files", () => {
    const view = reduceEvents([
      { type: "stage", id: "model", status: "done", detail: "x" },
      { type: "stage", id: "files", status: "active" },
      { type: "file", path: "index.html" },
    ]);
    expect(view.stages.model?.status).toBe("done");
    expect(view.stages.files?.status).toBe("active");
    expect(view.files).toEqual(["index.html"]);
  });
});

import { creditPercent, filterCommands, slashQuery } from "@/lib/run";

describe("credit meter", () => {
  it("shows what is left of the plan's quota in percent", () => {
    expect(creditPercent(5, 5)).toBe(100);
    expect(creditPercent(3, 5)).toBe(60);
  });
  it("is 0% at zero and never goes below 0 or above 100", () => {
    expect(creditPercent(0, 5)).toBe(0);
    expect(creditPercent(-1, 5)).toBe(0);
    expect(creditPercent(9, 5)).toBe(100);
  });
});

describe("slash commands", () => {
  it("opens only while the message is just a command", () => {
    expect(slashQuery("/")).toBe("");
    expect(slashQuery("/pl")).toBe("pl");
    expect(slashQuery("buat /game")).toBeNull();
    expect(slashQuery("/plan dulu")).toBeNull();
  });
  it("filters by what was typed", () => {
    expect(filterCommands("pl").map((c) => c.id)).toEqual(["plan"]);
    expect(filterCommands("").length).toBeGreaterThan(5);
    expect(filterCommands("zzz")).toEqual([]);
  });
});
