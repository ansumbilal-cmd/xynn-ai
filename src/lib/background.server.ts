import { AsyncLocalStorage } from "node:async_hooks";

/** The Worker's per-request context; only waitUntil is used. */
interface RequestCtx {
  waitUntil?: ((promise: Promise<unknown>) => void) | undefined;
}

const store = new AsyncLocalStorage<RequestCtx>();

/** Wraps one request (src/server.ts) so work started inside it can outlive the response. */
export function withRequestContext<T>(ctx: unknown, fn: () => T): T {
  const c = (ctx ?? {}) as RequestCtx;
  const waitUntil = typeof c.waitUntil === "function" ? c.waitUntil.bind(c) : undefined;
  return store.run({ waitUntil }, fn);
}

/**
 * Runs work after the response without holding it up. On Workers it is kept alive with waitUntil;
 * elsewhere (local dev) it simply runs on. Errors are logged, never thrown.
 */
export function runInBackground(label: string, work: () => Promise<unknown>): void {
  const task = (async () => {
    try {
      await work();
    } catch (error) {
      console.error(`[background] ${label}`, error);
    }
  })();
  try {
    store.getStore()?.waitUntil?.(task);
  } catch (error) {
    console.warn(`[background] ${label}: waitUntil unavailable`, error);
  }
}
