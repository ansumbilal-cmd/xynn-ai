// Central Model Registry + Automatic Model Fallback for XYNN AI (server only).
// One place lists every Gemini model the app may call: its real API ID, provider, availability
// status and how it is reached. The build server asks the router for a model; the router tries
// the plan's model first, then the priority chain, and reports the model the API actually confirmed.
import { GatewayError, listModels } from "@lovable.dev/ai-gateway";

export type Transport = "gateway" | "google-direct";
export type ModelStatus = "active" | "deprecated" | "unavailable";

export interface RegistryModel {
  /** Model ID sent to the Lovable AI gateway (exact gateway slug). */
  id: string;
  label: string;
  provider: "google";
  /** Status from the gateway catalog (checked 2026-12-17). Refreshed at runtime by checkAvailability(). */
  status: ModelStatus;
  /** Gateway says this model will be answered by another one after retirement. */
  replacedBy?: string;
  /** Model ID on Google's own endpoint, only when it is the SAME model (never a different model under this label). */
  directId?: string;
  /** false when the Lovable AI gateway does not serve this model at all (only the owner's Google key can). */
  onGateway?: boolean;
}

/** Every Gemini model a plan row (plans.gemini_slug) may store. */
export const MODEL_REGISTRY: Record<string, RegistryModel> = {
  "google/gemini-3.8-flash": {
    id: "google/gemini-3.8-flash",
    label: "Gemini 3.8 Flash",
    directId: "gemini-3.8-flash",
    provider: "google",
    status: "active",
  },
  "google/gemini-3.5-flash": {
    id: "google/gemini-3.5-flash",
    label: "Gemini 3.5 Flash",
    provider: "google",
    status: "deprecated",
    replacedBy: "google/gemini-3.8-flash",
    directId: "gemini-3.5-flash",
  },
  "google/gemini-3.6-flash": {
    id: "google/gemini-3.6-flash",
    label: "Gemini 3.6 Flash",
    directId: "gemini-3.6-flash",
    provider: "google",
    // Retired on the gateway (listed under retired_models, 2026-12-18); Google still serves it to active projects.
    status: "deprecated",
    onGateway: false,
  },
  "google/gemini-4-hydrogen": {
    id: "google/gemini-4-hydrogen",
    label: "Gemini 4 Hydrogen",
    directId: "gemini-4-hydrogen",
    provider: "google",
    status: "active",
  },
  "google/gemini-4-argon": {
    id: "google/gemini-4-argon",
    label: "Gemini 4 Argon",
    provider: "google",
    status: "active",
  },
  "google/gemini-4-carbon": {
    id: "google/gemini-4-carbon",
    label: "Gemini 4 Carbon",
    directId: "gemini-4-carbon",
    provider: "google",
    status: "active",
  },
  "google/gemini-3.1-flash-lite": {
    id: "google/gemini-3.1-flash-lite",
    label: "Gemini 3.1 Flash Lite",
    provider: "google",
    status: "active",
    directId: "gemini-3.1-flash-lite",
  },
};

/** Fallback order when the requested model is rate-limited, out of quota or unavailable. */
export const FALLBACK_PRIORITY = [
  "google/gemini-3.8-flash",
  "google/gemini-3.5-flash",
  "google/gemini-4-hydrogen",
] as const;

/**
 * Lunexa 2.2 route: the light, high-quota Gemini Flash Lite first, then the stable Flash and Hydrogen models.
 * Only Lunexa runs use this order; every other model keeps FALLBACK_PRIORITY.
 */
export const LUNEXA_ROUTE = [
  "google/gemini-3.1-flash-lite",
  "google/gemini-3.8-flash",
  "google/gemini-4-hydrogen",
] as const;
export const LUNEXA_PRIMARY = LUNEXA_ROUTE[0];
/** When every route answered "busy" (429 / quota), Lunexa waits this long and tries the list once more. */
export const LUNEXA_RETRY_MS = 2500;

/** Used when a plan row has no valid gemini_slug. Not a permanent hardcode: the plan row wins. */
export const DEFAULT_GEMINI = FALLBACK_PRIORITY[0];

/** Last resort on the owner's own Google key, reported under its real name. */
const DIRECT_LAST_RESORT = "gemini-3-flash-preview";

export function isKnownModel(id: string | null | undefined): id is string {
  return !!id && id in MODEL_REGISTRY;
}
export function labelOf(id: string): string {
  return MODEL_REGISTRY[id]?.label ?? id.replace(/^google\//, "");
}

export interface Candidate {
  model: string; // registry ID (or the raw Google ID for the last resort)
  transport: Transport;
  apiModel: string; // exact ID sent to the API
}

/** Order of attempts: requested model first, then the priority chain. The owner's Google key is tried first
 * only for a model Google serves under the same ID; otherwise the gateway serves it. */
export function buildCandidates(
  requested: string,
  hasDirectKey: boolean,
  unavailable: Set<string> = new Set(),
  allowFallback = true,
  priority: readonly string[] = FALLBACK_PRIORITY,
): Candidate[] {
  // A locked model is tried only under its own ID (owner's key, then gateway): never another model.
  const order = (allowFallback ? [requested, ...priority] : [requested]).filter(
    (m, i, a) => a.indexOf(m) === i,
  );
  const out: Candidate[] = [];
  for (const id of order) {
    const m = MODEL_REGISTRY[id];
    if (!m || m.status === "unavailable") continue;
    if (hasDirectKey && m.directId)
      out.push({ model: id, transport: "google-direct", apiModel: m.directId });
    // Missing from the gateway listing only rules out the gateway route; Google may still serve it.
    if (m.onGateway !== false && !unavailable.has(id))
      out.push({ model: id, transport: "gateway", apiModel: id });
  }
  if (hasDirectKey && allowFallback)
    out.push({
      model: DIRECT_LAST_RESORT,
      transport: "google-direct",
      apiModel: DIRECT_LAST_RESORT,
    });
  return out;
}

/** Error from Google's own endpoint, with its HTTP status kept for classification. */
export class DirectGoogleError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "DirectGoogleError";
  }
}

export type FailureKind = "fallback" | "auth" | "fatal";

const MODEL_MISSING =
  /invalid model|model[^.]{0,40}(not found|not available|unsupported|not supported|does not exist)|is not found for api version|no longer available/i;

/** fallback: rate limit, quota, model unavailable, provider outage or network. auth: key/permission problems.
 * fatal: prompt or request errors — switching models would not help and is not done. */
export function classifyFailure(error: unknown): FailureKind {
  if (error instanceof DirectGoogleError) {
    if (error.status === 401 || error.status === 403) return "auth";
    if (error.status === 429 || error.status === 404 || error.status >= 500) return "fallback";
    if (/RESOURCE_EXHAUSTED|quota/i.test(error.message) || MODEL_MISSING.test(error.message))
      return "fallback";
    if (error.status === 0) return "fallback"; // network / empty stream
    return "fatal";
  }
  if (error instanceof GatewayError) {
    switch (error.code) {
      case "rate_limited":
      case "payment_required":
      case "network_error":
      case "timeout":
        return "fallback";
      case "authentication_error":
      case "permission_denied":
        return "auth";
      case "operation_failed":
        return (error.httpStatus ?? 500) >= 500 || error.httpStatus === 404 ? "fallback" : "fatal";
      case "request_rejected":
        return error.httpStatus === 404 || MODEL_MISSING.test(error.message) ? "fallback" : "fatal";
      default:
        return "fatal";
    }
  }
  if (error instanceof TypeError) return "fallback"; // fetch network failure
  return "fatal";
}

export function failureReason(error: unknown): string {
  if (error instanceof GatewayError)
    return `${error.code}${error.httpStatus ? ` (HTTP ${error.httpStatus})` : ""}`;
  if (error instanceof DirectGoogleError) return `Google HTTP ${error.status || "—"}`;
  return error instanceof Error ? error.message.slice(0, 120) : String(error);
}

/** Models the gateway currently lists for this workspace. Cached 10 minutes; on failure nothing is excluded. */
let catalog: { at: number; ids: Set<string> } | null = null;
/** Chat models the gateway lists right now (cached 10 minutes); null when the listing cannot be read. */
export async function gatewayCatalog(): Promise<Set<string> | null> {
  try {
    if (!catalog || Date.now() - catalog.at > 600_000) {
      const list = await listModels();
      if (list.workspace_models === "public_only_invalid_key") return null;
      catalog = {
        at: Date.now(),
        ids: new Set(
          list.data
            .filter((m) => m.supported_surfaces.includes("chat-completions"))
            .map((m) => m.id),
        ),
      };
    }
    return catalog.ids;
  } catch (e) {
    console.warn(
      "[model-router] listModels failed, not excluding any model",
      e instanceof Error ? e.message : e,
    );
    return null;
  }
}

export async function unavailableModels(): Promise<Set<string>> {
  const ids = await gatewayCatalog();
  if (!ids) return new Set();
  return new Set(Object.keys(MODEL_REGISTRY).filter((id) => !ids.has(id)));
}

export interface Attempt {
  model: string;
  transport: Transport;
  apiModel: string;
  ok: boolean;
  reason?: string;
  ms: number;
}

/** Per-run router state: shared by the plan, build and review calls of one run. */
export interface RouteState {
  requested: string;
  /** Model the API confirmed in its response for the last successful call. */
  actual: string | null;
  confirmed: boolean;
  attempts: Attempt[];
  /** Candidate that worked last, so the next call in the same run starts there. */
  sticky: Candidate | null;
  /** false when the user locked the model: only the requested model is tried. */
  allowFallback: boolean;
  /** Models tried after the requested one; FALLBACK_PRIORITY unless the run asked for its own order (Lunexa). */
  priority: readonly string[];
  /** Extra full passes over the list after every route was busy (rate limit / quota). 0 for normal runs. */
  busyRetries: number;
  log: (text: string) => void;
}

export function newRoute(
  requested: string,
  log: (text: string) => void,
  allowFallback = true,
  options: { priority?: readonly string[]; busyRetries?: number } = {},
): RouteState {
  return {
    requested,
    actual: null,
    confirmed: false,
    attempts: [],
    sticky: null,
    allowFallback,
    priority: options.priority ?? FALLBACK_PRIORITY,
    busyRetries: options.busyRetries ?? 0,
    log,
  };
}

/** What really happened in a run, for the build log: requested vs. processed model and whether it fell back. */
export interface RouteSummary {
  requested: string;
  requestedLabel: string;
  provider: string | null;
  apiModel: string | null;
  reported: string | null;
  confirmed: boolean;
  fallback: boolean;
}

export function summarizeRoute(route: RouteState): RouteSummary {
  const s = route.sticky;
  return {
    requested: route.requested,
    requestedLabel: labelOf(route.requested),
    provider: s
      ? s.transport === "gateway"
        ? "Google via Lovable AI gateway"
        : "Google Gemini API (GEMINI_API_KEY)"
      : route.actual
        ? "lihat model yang dilaporkan"
        : null,
    apiModel: s?.apiModel ?? null,
    reported: route.actual,
    confirmed: route.confirmed,
    fallback: !!s && s.model !== route.requested,
  };
}

/**
 * Run one call with automatic fallback. `run` performs the request on one candidate and must resolve with
 * the model name the API reported (or null when the API sent none). `delivered()` tells whether text already
 * reached the user: after that, no fallback happens, so an answer is never produced twice.
 */
export async function withFallback(
  route: RouteState,
  hasDirectKey: boolean,
  run: (c: Candidate) => Promise<string | null>,
  delivered: () => boolean,
  wait: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
): Promise<void> {
  for (let pass = 0; ; pass++) {
    try {
      return await fallbackPass(route, hasDirectKey, run, delivered);
    } catch (error) {
      // Every route was busy: a short pause, then the whole list again (Lunexa only). Nothing was streamed yet.
      if (pass >= route.busyRetries || delivered() || classifyFailure(error) !== "fallback") throw error;
      const ms = LUNEXA_RETRY_MS * (pass + 1);
      route.log(`Semua jalur model sedang sibuk. Menunggu ${ms / 1000} dtk lalu mencoba lagi…`);
      await wait(ms);
    }
  }
}

async function fallbackPass(
  route: RouteState,
  hasDirectKey: boolean,
  run: (c: Candidate) => Promise<string | null>,
  delivered: () => boolean,
): Promise<void> {
  const unavailable = await unavailableModels();
  let list = buildCandidates(
    route.requested,
    hasDirectKey,
    unavailable,
    route.allowFallback,
    route.priority,
  );
  if (route.sticky)
    list = [
      route.sticky,
      ...list.filter(
        (c) => !(c.apiModel === route.sticky!.apiModel && c.transport === route.sticky!.transport),
      ),
    ];
  const wanted = route.allowFallback ? [route.requested, ...route.priority] : [route.requested];
  for (const id of unavailable)
    if (wanted.includes(id) && !route.attempts.some((a) => a.model === id))
      route.attempts.push({
        model: id,
        transport: "gateway",
        apiModel: id,
        ok: false,
        reason: "tidak ada di katalog gateway",
        ms: 0,
      });

  let lastError: unknown = new Error(
    list.length === 0
      ? `${labelOf(route.requested)} tidak bisa dipanggil: tidak ada jalur API yang tersedia.`
      : "Tidak ada model yang tersedia.",
  );
  let directDisabled = false;
  for (const c of list) {
    if (directDisabled && c.transport === "google-direct") continue;
    const t0 = Date.now();
    try {
      const reported = await run(c);
      route.attempts.push({
        model: c.model,
        transport: c.transport,
        apiModel: c.apiModel,
        ok: true,
        ms: Date.now() - t0,
      });
      route.actual = reported ?? c.apiModel;
      route.confirmed = !!reported;
      if (
        !route.sticky ||
        route.sticky.apiModel !== c.apiModel ||
        route.sticky.transport !== c.transport
      ) {
        route.log(
          route.confirmed
            ? `Model yang memproses: ${route.actual} (dikonfirmasi API, lewat ${c.transport === "gateway" ? "Lovable AI gateway" : "kunci Google"}).`
            : `Model yang memproses: ${c.apiModel} (API tidak mengirim nama model, belum terkonfirmasi).`,
        );
      }
      route.sticky = c;
      return;
    } catch (error) {
      const kind = classifyFailure(error);
      const reason = failureReason(error);
      route.attempts.push({
        model: c.model,
        transport: c.transport,
        apiModel: c.apiModel,
        ok: false,
        reason,
        ms: Date.now() - t0,
      });
      console.error("[model-router] attempt failed", {
        model: c.apiModel,
        transport: c.transport,
        kind,
        reason,
      });
      lastError = error;
      if (delivered()) throw error; // part of the answer already streamed: never run it twice
      if (kind === "auth" && c.transport === "google-direct") {
        // The owner's Google key was refused: stop using that key, keep the same model on the gateway.
        directDisabled = true;
        route.log(
          "Kunci Google ditolak (autentikasi). Kunci itu tidak dipakai lagi di proses ini.",
        );
        continue;
      }
      if (kind !== "fallback") throw error; // prompt or auth error: no model switch
      if (!route.allowFallback) {
        route.log(
          `${labelOf(c.model)} gagal: ${reason}. Model dikunci, jadi tidak pindah ke model lain.`,
        );
        continue; // only the same model on its other route, if any
      }
      route.log(
        `${labelOf(c.model)} (${c.transport === "gateway" ? "gateway" : "kunci Google"}) gagal: ${reason}. Mencoba model berikutnya…`,
      );
    }
  }
  throw lastError;
}
