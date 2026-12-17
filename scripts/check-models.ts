// Live check of every model in the router chain: `bun scripts/check-models.ts`
// Needs LOVABLE_API_KEY (and optionally GEMINI_API_KEY). Prints requested vs. API-reported model, status and timing.
import { GatewayError, generateChatCompletion, listModels } from "@lovable.dev/ai-gateway";
import { FALLBACK_PRIORITY, MODEL_REGISTRY } from "../src/lib/model-registry";

const list = await listModels().catch(() => null);
const listed = new Set(list?.data.map((m) => m.id) ?? []);
console.log(`Gateway catalog: ${list ? (list.workspace_models ?? "?") : "unreachable"}`);
for (const id of [...new Set([...FALLBACK_PRIORITY, ...Object.keys(MODEL_REGISTRY)])]) {
  const t0 = Date.now();
  try {
    const r = (await generateChatCompletion({
      model: id as never,
      messages: [{ role: "user", content: "Reply with OK" }],
    } as never)) as { model?: string };
    console.log(`OK     ${id} → API reported: ${r.model ?? "(none)"} · ${Date.now() - t0} ms`);
  } catch (e) {
    const why = e instanceof GatewayError ? `${e.code} HTTP ${e.httpStatus ?? "—"}` : String(e);
    console.log(`${listed.has(id) ? "FAILED" : "N/A   "} ${id} → ${why}`);
  }
}
const key = process.env.GEMINI_API_KEY;
if (key) {
  for (const id of [
    "gemini-3.8-flash",
    "gemini-3.5-flash",
    "gemini-4-hydrogen",
    "gemini-4-carbon",
    "gemini-3-flash-preview",
  ]) {
    const res = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
      {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
        body: JSON.stringify({ model: id, messages: [{ role: "user", content: "Reply with OK" }] }),
      },
    );
    const body = (await res.json().catch(() => ({}))) as { model?: string };
    console.log(
      `${res.ok ? "OK    " : "FAILED"} google-direct ${id} → HTTP ${res.status}, reported: ${body.model ?? "(none)"}`,
    );
  }
}
