import { describe, expect, it, vi } from "vitest";

vi.mock("@lovable.dev/ai-gateway", () => {
  class GatewayError extends Error {
    constructor(
      public code: string,
      public httpStatus?: number,
      message = code,
    ) {
      super(message);
    }
  }
  return {
    GatewayError,
    listModels: vi.fn(async () => ({
      object: "list",
      workspace_models: "included",
      data: [
        { id: "google/gemini-3.8-flash", supported_surfaces: ["chat-completions"] },
        { id: "google/gemini-3.5-flash", supported_surfaces: ["chat-completions"] },
        { id: "google/gemini-4-hydrogen", supported_surfaces: ["chat-completions"] },
      ],
    })),
  };
});

import { GatewayError } from "@lovable.dev/ai-gateway";
import {
  DirectGoogleError,
  FALLBACK_PRIORITY,
  buildCandidates,
  classifyFailure,
  newRoute,
  withFallback,
} from "@/lib/model-registry";

const G = GatewayError as unknown as new (code: string, status?: number, msg?: string) => Error;

describe("model registry", () => {
  it("priority is 3.8 Flash, 3.5 Flash, 4 Hydrogen", () => {
    expect(FALLBACK_PRIORITY).toEqual([
      "google/gemini-3.8-flash",
      "google/gemini-3.5-flash",
      "google/gemini-4-hydrogen",
    ]);
  });
  it("never sends a different model under a label (no hydrogen → 3.5 alias)", () => {
    const c = buildCandidates("google/gemini-4-hydrogen", true);
    expect(c[0]).toEqual({
      model: "google/gemini-4-hydrogen",
      transport: "google-direct",
      apiModel: "gemini-4-hydrogen",
    });
    expect(c[1]?.apiModel).toBe("google/gemini-4-hydrogen");
  });
  it("classifies errors", () => {
    expect(classifyFailure(new G("rate_limited", 429))).toBe("fallback");
    expect(classifyFailure(new G("payment_required", 402))).toBe("fallback");
    expect(classifyFailure(new G("request_rejected", 400, "invalid model: x"))).toBe("fallback");
    expect(classifyFailure(new G("request_rejected", 400, "messages must not be empty"))).toBe(
      "fatal",
    );
    expect(classifyFailure(new G("authentication_error", 401))).toBe("auth");
    expect(classifyFailure(new DirectGoogleError(429, "RESOURCE_EXHAUSTED"))).toBe("fallback");
    expect(classifyFailure(new DirectGoogleError(400, "Invalid JSON payload"))).toBe("fatal");
  });
});

describe("automatic fallback", () => {
  it("moves to 3.5 Flash when 3.8 Flash hits a rate limit, and reports the confirmed model", async () => {
    const route = newRoute("google/gemini-3.8-flash", () => {});
    await withFallback(
      route,
      false,
      async (c) => {
        if (c.apiModel === "google/gemini-3.8-flash") throw new G("rate_limited", 429);
        return c.apiModel; // what the API echoes back
      },
      () => false,
    );
    expect(route.actual).toBe("google/gemini-3.5-flash");
    expect(route.confirmed).toBe(true);
    expect(route.attempts.map((a) => a.ok)).toEqual([false, true]);
  });
  it("does not switch model on a prompt error", async () => {
    const route = newRoute("google/gemini-3.8-flash", () => {});
    const run = vi.fn(async () => {
      throw new G("request_rejected", 400, "bad prompt");
    });
    await expect(withFallback(route, false, run, () => false)).rejects.toThrow();
    expect(run).toHaveBeenCalledTimes(1);
  });
  it("does not switch model on an auth error", async () => {
    const route = newRoute("google/gemini-3.8-flash", () => {});
    const run = vi.fn(async () => {
      throw new G("authentication_error", 401);
    });
    await expect(withFallback(route, false, run, () => false)).rejects.toThrow();
    expect(run).toHaveBeenCalledTimes(1);
  });
  it("does not fall back after text was already streamed", async () => {
    const route = newRoute("google/gemini-3.8-flash", () => {});
    const run = vi.fn(async () => {
      throw new G("rate_limited", 429);
    });
    await expect(withFallback(route, false, run, () => true)).rejects.toThrow();
    expect(run).toHaveBeenCalledTimes(1);
  });
  it("marks the model unconfirmed when the API sends no model name", async () => {
    const route = newRoute("google/gemini-3.8-flash", () => {});
    await withFallback(
      route,
      false,
      async () => null,
      () => false,
    );
    expect(route.confirmed).toBe(false);
  });
});
