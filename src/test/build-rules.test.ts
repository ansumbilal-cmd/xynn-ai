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
    expect(detectIssues([{ path: "a.css", content: "a{}" }], "web").join(" ")).toContain("index.html tidak ada");
    const issues = detectIssues([{ path: "index.html", content: '<html><body><script src="script.js"></script></body></html>' }], "web");
    expect(issues.join(" ")).toContain("script.js");
  });
  it("passes a consistent project", () => {
    expect(detectIssues([{ path: "index.html", content: "<html><body><style>a{}</style></body></html>" }], "web")).toEqual([]);
  });
});
