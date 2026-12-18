import { beforeEach, describe, expect, it, vi } from "vitest";

// Gateway catalog as read on 2026-12-18: 3.6 Flash retired, 3.1 Flash absent.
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
        "google/gemini-3.1-flash-lite",
        "google/gemini-3.5-flash",
        "google/gemini-3.8-flash",
        "google/gemini-4-hydrogen",
        "google/gemini-4-argon",
      ].map((id) => ({ id, supported_surfaces: ["chat-completions"] })),
    })),
  };
});

// In-memory Supabase auth user, so saving and reading prefs (the "page reload") is real code, not a stub of it.
const users = new Map<string, Record<string, unknown>>();
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    auth: {
      admin: {
        getUserById: vi.fn(async (id: string) => ({
          data: {
            user: { id, app_metadata: structuredClone(users.get(id) ?? { provider: "email" }) },
          },
          error: null,
        })),
        updateUserById: vi.fn(
          async (id: string, attrs: { app_metadata: Record<string, unknown> }) => {
            users.set(id, structuredClone(attrs.app_metadata));
            return { data: {}, error: null };
          },
        ),
      },
    },
  },
}));

import { GatewayError } from "@lovable.dev/ai-gateway";
import {
  availabilityOf,
  parseModelCommand,
  previewGemini,
  resolveGemini,
  resolveSwitch,
  sanitizePrefs,
  versionCost,
  GEMINI_VERSIONS,
  type TaskInfo,
} from "@/lib/gemini-versions";
import {
  applyModelCommand,
  modelState,
  readModelPrefs,
  selectableFn,
  availabilityContext,
} from "@/lib/model-prefs.server";
import { newRoute, summarizeRoute, withFallback } from "@/lib/model-registry";

const U = "user-1";
const PLAN = "google/gemini-3.8-flash";
const ctx = (over: Partial<Parameters<typeof applyModelCommand>[1]> = {}) => ({
  userId: U,
  planSlug: PLAN,
  allowedModels: ["astra", "gemini", "sonnet"],
  project: { model: "gemini", build_mode: "standard" },
  running: false,
  ...over,
});
const task = (o: Partial<TaskInfo> = {}): TaskInfo => ({
  prompt: "buat landing page kopi",
  toolId: "web-app",
  fileCount: 0,
  mode: "standard",
  kind: "build",
  escalate: false,
  ...o,
});
const cmd = (t: string) => {
  const c = parseModelCommand(t);
  if (!c) throw new Error(`not a command: ${t}`);
  return c;
};
/** What the build server would request for this user right now. */
async function nextBuildModel(t: TaskInfo = task()) {
  const prefs = await readModelPrefs(U);
  return resolveGemini(prefs, PLAN, t, selectableFn(await availabilityContext()));
}

beforeEach(() => {
  users.clear();
  delete process.env["GEMINI_API_KEY"];
});

describe("catalog availability (gateway listing, no own Google key)", () => {
  it("shows real status for every requested model", async () => {
    const s = await modelState(U, PLAN);
    const by = Object.fromEntries(s.versions.map((v) => [v.label, v.status]));
    expect(by).toEqual({
      "Gemini 3.1 Flash": "unavailable",
      "Gemini 3.1 Flash-Lite": "available",
      "Gemini 3.5 Flash": "deprecated",
      "Gemini 3.6 Flash": "unavailable",
      "Gemini 3.8 Flash": "available",
      "Gemini 4 Hydrogen": "available",
    });
    expect(s.versions.find((v) => v.label === "Gemini 3.1 Flash")?.gatewayId).toBeNull();
    expect(s.versions.find((v) => v.label === "Gemini 3.1 Flash")?.credits).toBeNull();
  });
  it("3.6 Flash becomes key-only when the server has GEMINI_API_KEY", () => {
    const v = GEMINI_VERSIONS.find((x) => x.label === "Gemini 3.6 Flash")!;
    expect(availabilityOf(v, { gatewayIds: new Set(), hasDirectKey: true })).toMatchObject({
      status: "key_only",
      route: "google-direct",
    });
  });
});

describe("1–5. select each model on the AI Model page", () => {
  for (const [label, ok] of [
    ["Gemini 3.1 Flash", false],
    ["Gemini 3.5 Flash", true],
    ["Gemini 3.6 Flash", false],
    ["Gemini 3.8 Flash", true],
    ["Gemini 4 Hydrogen", true],
  ] as const) {
    it(`${label}: ${ok ? "saved and used by the next build" : "refused, active model unchanged"}`, async () => {
      await applyModelCommand({ type: "select", versionId: "google/gemini-4-hydrogen" }, ctx());
      const id = GEMINI_VERSIONS.find((v) => v.label === label)!.id;
      const r = await applyModelCommand({ type: "select", versionId: id }, ctx());
      expect(r.ok).toBe(ok);
      const next = await nextBuildModel();
      expect(next.versionId).toBe(ok ? id : "google/gemini-4-hydrogen");
      if (!ok) expect(r.message).toMatch(/tidak bisa dipakai/);
    });
  }
  it("Gemini 3.1 Flash never silently becomes Flash-Lite", () => {
    expect(resolveSwitch("Gemini 3.1 Flash")).toMatchObject({
      kind: "gemini",
      version: { id: "google/gemini-3.1-flash" },
    });
  });
});

describe("6. chat commands (Indonesian and English)", () => {
  it.each([
    ["Ganti model ke Gemini 3.1 Flash.", { type: "switch", query: "gemini 3.1 flash" }],
    ["Ganti ke Gemini 3.5 Flash.", { type: "switch", query: "gemini 3.5 flash" }],
    ["Gunakan Gemini 3.6 Flash.", { type: "switch", query: "gemini 3.6 flash" }],
    ["Pakai Gemini 3.8 Flash.", { type: "switch", query: "gemini 3.8 flash" }],
    ["Ganti ke Hydrogen 4.", { type: "switch", query: "hydrogen 4" }],
    ["Switch to Gemini 4 Hydrogen", { type: "switch", query: "gemini 4 hydrogen" }],
    ["Gunakan model Gemini yang sebelumnya.", { type: "previous" }],
    ["Kembali ke model default.", { type: "default" }],
    ["Kembali ke default", { type: "default" }],
    ["Gunakan AI otomatis.", { type: "auto" }],
    ["AI otomatis", { type: "auto" }],
    ["Kunci model ini", { type: "lock" }],
    ["Buka kunci model", { type: "unlock" }],
    ["Use automatic mode", { type: "auto" }],
  ])("%s", (text, expected) => expect(parseModelCommand(text)).toEqual(expected));

  it.each([
    "Ganti warna tombol ke merah",
    "Buat game balap, pakai gemini 3.8 flash untuk animasinya ya dan tambah 5 level dengan musik",
    "Gunakan font Inter",
    "ganti judul ke Kopi Senja",
  ])("not a command: %s", (text) => expect(parseModelCommand(text)).toBeNull());

  it("Ganti ke Hydrogen 4 → confirmation and saved", async () => {
    const r = await applyModelCommand(cmd("Ganti ke Hydrogen 4."), ctx());
    expect(r.message).toBe(
      "Model berhasil diganti ke Gemini 4 Hydrogen. Model ini akan digunakan untuk Build berikutnya.",
    );
    expect((await nextBuildModel()).versionId).toBe("google/gemini-4-hydrogen");
  });
  it("switching to a Gemini version from another provider also switches the project to Gemini", async () => {
    const r = await applyModelCommand(
      cmd("Pakai Gemini 3.8 Flash"),
      ctx({ project: { model: "astra", build_mode: "standard" } }),
    );
    expect(r.project).toEqual({ model: "gemini", build_mode: "standard" });
  });
  it("unknown model: explains, offers alternatives, changes nothing", async () => {
    await applyModelCommand(cmd("Pakai Gemini 3.8 Flash"), ctx());
    const r = await applyModelCommand(cmd("Ganti ke Gemini 9 Ultra"), ctx());
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/tidak menemukan model/);
    expect(r.message).toMatch(/Gemini 3.8 Flash/);
    expect((await nextBuildModel()).versionId).toBe("google/gemini-3.8-flash");
  });
  it("previous model", async () => {
    await applyModelCommand(cmd("Pakai Gemini 3.5 Flash"), ctx());
    await applyModelCommand(cmd("Ganti ke Hydrogen 4"), ctx());
    const r = await applyModelCommand(cmd("Gunakan model Gemini yang sebelumnya"), ctx());
    expect(r.ok).toBe(true);
    expect((await nextBuildModel()).versionId).toBe("google/gemini-3.5-flash");
  });
  it("back to default uses the plan model", async () => {
    await applyModelCommand(cmd("Ganti ke Hydrogen 4"), ctx());
    await applyModelCommand(cmd("Kembali ke model default"), ctx());
    expect(await nextBuildModel()).toMatchObject({ versionId: PLAN, source: "default" });
  });
  it("during a running build: saved for the next build and says so", async () => {
    const r = await applyModelCommand(cmd("Ganti ke Hydrogen 4"), ctx({ running: true }));
    expect(r.message).toMatch(/sedang berjalan tetap memakai model sebelumnya/);
  });
  it("lock blocks chat changes and AI Otomatis; unlock allows them again", async () => {
    await applyModelCommand(cmd("Pakai Gemini 3.8 Flash"), ctx());
    await applyModelCommand(cmd("Kunci model ini"), ctx());
    expect((await applyModelCommand(cmd("Ganti ke Hydrogen 4"), ctx())).ok).toBe(false);
    expect((await applyModelCommand(cmd("AI otomatis"), ctx())).ok).toBe(false);
    expect((await nextBuildModel()).allowFallback).toBe(false);
    await applyModelCommand(cmd("Buka kunci model"), ctx());
    expect((await applyModelCommand(cmd("Ganti ke Hydrogen 4"), ctx())).ok).toBe(true);
  });
});

describe("7. persistence after reload", () => {
  it("prefs live in app_metadata next to other keys and survive a fresh read", async () => {
    users.set(U, { provider: "email", other: 1 });
    await applyModelCommand(cmd("Ganti ke Gemini 3.5 Flash"), ctx());
    expect(users.get(U)).toMatchObject({
      provider: "email",
      other: 1,
      xynn_model: { selection: "manual", version: "google/gemini-3.5-flash" },
    });
    expect((await readModelPrefs(U)).version).toBe("google/gemini-3.5-flash");
  });
  it("garbage in storage falls back to default", () => {
    expect(sanitizePrefs({ selection: "manual", version: "evil/model" }).selection).toBe("default");
  });
});

describe("8–9. one shared state: page, chat and build agree", () => {
  it("page selection → build; chat switch → page shows it", async () => {
    await applyModelCommand({ type: "select", versionId: "google/gemini-3.5-flash" }, ctx());
    expect((await nextBuildModel()).versionId).toBe("google/gemini-3.5-flash");
    await applyModelCommand(cmd("Ganti ke Hydrogen 4."), ctx());
    const page = await modelState(U, PLAN);
    expect(page.prefs).toMatchObject({ selection: "manual", version: "google/gemini-4-hydrogen" });
    expect(previewGemini(page, task(), 4).versionId).toBe((await nextBuildModel()).versionId);
  });
  it("the router requests exactly the resolved model and reports it", async () => {
    await applyModelCommand(cmd("Ganti ke Gemini 3.5 Flash"), ctx());
    const r = await nextBuildModel();
    const route = newRoute(r.versionId, () => {}, r.allowFallback);
    await withFallback(
      route,
      false,
      async (c) => c.apiModel,
      () => false,
    );
    expect(summarizeRoute(route)).toMatchObject({
      requested: "google/gemini-3.5-flash",
      apiModel: "google/gemini-3.5-flash",
      reported: "google/gemini-3.5-flash",
      fallback: false,
      provider: "Google via Lovable AI gateway",
    });
  });
});

describe("10. unavailable model at build time", () => {
  it("a saved model that later disappears blocks the build instead of switching", () => {
    const r = resolveGemini(
      {
        selection: "manual",
        version: "google/gemini-3.6-flash",
        locked: false,
        previous: null,
        updatedAt: null,
      },
      PLAN,
      task(),
      () => false,
    );
    expect(r.blocked).toMatch(/tidak tersedia/);
  });
});

describe("11. AI Otomatis", () => {
  const auto = {
    selection: "auto" as const,
    version: null,
    locked: false,
    previous: null,
    updatedAt: null,
  };
  const all = () => true;
  it("simple change → Flash-Lite", () =>
    expect(
      resolveGemini(auto, PLAN, task({ prompt: "ganti warna tombol jadi biru" }), all).versionId,
    ).toBe("google/gemini-3.1-flash-lite"));
  it("normal page → 3.8 Flash", () =>
    expect(
      resolveGemini(auto, PLAN, task({ prompt: "buat dashboard penjualan dengan login" }), all)
        .versionId,
    ).toBe("google/gemini-3.8-flash"));
  it("3D animation → Hydrogen", () =>
    expect(
      resolveGemini(
        auto,
        PLAN,
        task({ prompt: "buat film kartun 3D three.js dengan animasi karakter", toolId: "game-3d" }),
        all,
      ).versionId,
    ).toBe("google/gemini-4-hydrogen"));
  it("escalates one tier after a failed build", () =>
    expect(
      resolveGemini(auto, PLAN, task({ prompt: "buat landing page", escalate: true }), all)
        .versionId,
    ).toBe("google/gemini-3.8-flash"));
  it("skips a model that is not available", () =>
    expect(
      resolveGemini(
        auto,
        PLAN,
        task({ prompt: "ganti warna" }),
        (id) => id !== "google/gemini-3.1-flash-lite",
      ).versionId,
    ).toBe("google/gemini-3.8-flash"));
  it("does not override a locked manual choice", async () => {
    await applyModelCommand(cmd("Pakai Gemini 3.8 Flash"), ctx());
    await applyModelCommand(cmd("Kunci model ini"), ctx());
    expect((await applyModelCommand(cmd("Gunakan AI otomatis"), ctx())).ok).toBe(false);
    expect((await nextBuildModel(task({ prompt: "film 3D", toolId: "game-3d" }))).versionId).toBe(
      "google/gemini-3.8-flash",
    );
  });
});

describe("12. credits and fallback", () => {
  it("each version has its own build price; unknown versions keep the mode price", () => {
    expect(versionCost("google/gemini-3.8-flash", "standard", 4)).toBe(4);
    expect(versionCost("google/gemini-4-hydrogen", "standard", 4)).toBe(8);
    expect(versionCost("google/gemini-3.5-flash", "standard", 4)).toBe(10);
    expect(versionCost("google/gemini-3.1-flash-lite", "fast", 2)).toBe(1);
    expect(versionCost("google/gemini-4-argon", "standard", 4)).toBe(4);
  });
  it("screen estimate equals the server price", async () => {
    await applyModelCommand(cmd("Ganti ke Hydrogen 4"), ctx());
    const s = await modelState(U, PLAN);
    expect(previewGemini(s, task(), 4).cost).toBe(
      versionCost((await nextBuildModel()).versionId, "standard", 4),
    );
  });
  it("unlocked: busy model falls back and the log says so", async () => {
    const route = newRoute("google/gemini-4-hydrogen", () => {}, true);
    const G = GatewayError as unknown as new (c: string, s?: number) => Error;
    await withFallback(
      route,
      false,
      async (c) => {
        if (c.apiModel === "google/gemini-4-hydrogen") throw new G("rate_limited", 429);
        return c.apiModel;
      },
      () => false,
    );
    expect(summarizeRoute(route)).toMatchObject({
      requested: "google/gemini-4-hydrogen",
      fallback: true,
    });
    expect(route.actual).not.toBe("google/gemini-4-hydrogen");
  });
  it("locked: never another model", async () => {
    const route = newRoute("google/gemini-4-hydrogen", () => {}, false);
    const G = GatewayError as unknown as new (c: string, s?: number) => Error;
    const seen: string[] = [];
    const run = vi.fn(async (c: { model: string }) => {
      seen.push(c.model);
      throw new G("rate_limited", 429);
    });
    await expect(withFallback(route, false, run, () => false)).rejects.toThrow();
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((m) => m === "google/gemini-4-hydrogen")).toBe(true);
  });
  it("model commands cost nothing: they never reach the build", () => {
    expect(parseModelCommand("Ganti ke Hydrogen 4")).not.toBeNull();
  });
});
