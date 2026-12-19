/**
 * Shared plugin engine: the one place that turns installed plugins into what a model reads.
 * It has no model-specific code. build.server.ts calls it once per run and passes the result to whichever
 * model the run resolves to (Gemini 3.8 Flash, Gemini 4 Hydrogen, Claude, Astra...), so every model gets the
 * same plugins.
 *
 * Model adapter: Xynn's build engine speaks a text protocol (=== FILE === blocks), not native tool calls, so
 * plugins reach models as instructions. This works the same on models with and without tool calling; that
 * is the orchestration fallback. Executable tools and local MCP servers are reported as unavailable instead
 * of being pretended.
 */
import type { InstalledPlugin, PluginSkill } from "./adapter";

const MAX_SECTION = 70_000;
const STOP = new Set(
  "the a an and or of to for in on with use when user asks make makes style shot reel yang dan di ke dari untuk dengan buat bikin ini itu".split(
    " ",
  ),
);

function words(text: string): string[] {
  return (
    text
      .toLowerCase()
      .match(/[a-z0-9][a-z0-9-]{2,}/g)
      ?.filter((w) => !STOP.has(w)) ?? []
  );
}

export interface SelectedSkill {
  plugin: InstalledPlugin;
  skill: PluginSkill;
  reason: "named" | "matched";
}

/** Picks the skills a request asks for: by name ("/roblox", "roblox", "@animation-skills") or clear overlap. */
export function selectSkills(plugins: InstalledPlugin[], request: string): SelectedSkill[] {
  const text = request.toLowerCase();
  const live = plugins
    .filter((p) => p.enabled && p.status === "installed")
    .flatMap((p) => p.skills.filter((s) => s.enabled).map((skill) => ({ plugin: p, skill })));
  if (live.length === 0) return [];

  const named = live.filter(({ plugin, skill }) => {
    const names = [skill.id, skill.name.toLowerCase(), skill.id.replace(/-/g, " ")];
    if (
      names.some(
        (n) => n.length >= 3 && new RegExp(`(^|[^a-z0-9])/?${escape(n)}([^a-z0-9]|$)`).test(text),
      )
    )
      return true;
    return text.includes(`@${plugin.id}`) && plugin.skills.length === 1;
  });
  if (named.length) return named.slice(0, 3).map((x) => ({ ...x, reason: "named" as const }));

  const want = new Set(words(request));
  const scored = live
    .map((x) => ({
      x,
      score: words(`${x.skill.name} ${x.skill.description}`).filter((w) => want.has(w)).length,
    }))
    .filter((s) => s.score >= 3)
    .sort((a, b) => b.score - a.score);
  return scored.slice(0, 2).map((s) => ({ ...s.x, reason: "matched" as const }));
}

function escape(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** The prompt section every model receives. Empty when the user has no enabled plugin. */
export function pluginSection(plugins: InstalledPlugin[], request: string): string {
  const enabled = plugins.filter((p) => p.enabled && p.status === "installed");
  if (enabled.length === 0) return "";
  const selected = selectSkills(enabled, request);

  const catalog = enabled
    .map((p) => {
      const skills = p.skills.filter((s) => s.enabled);
      const list = skills.length
        ? skills.map((s) => `  - ${s.name}: ${s.description.slice(0, 160)}`).join("\n")
        : "  (tidak ada skill instruksi)";
      return `- ${p.name} v${p.version} (@${p.id})\n${list}`;
    })
    .join("\n");

  let out = `=== INSTALLED PLUGINS (shared by every model) ===
The user installed these plugins in Xynn Plugin Hub. They apply to whichever model is running.
${catalog}
`;
  if (selected.length === 0) {
    out += `No plugin skill was requested for this message. Use one only if the user names it.\n`;
    return out.slice(0, MAX_SECTION);
  }

  for (const { plugin, skill } of selected) {
    const scripts = skill.localScripts.length
      ? `\nNOTE: this skill was written for a local runner and mentions ${skill.localScripts.slice(0, 5).join(", ")}. Xynn cannot run those scripts or shell commands. Do not output shell steps. Recreate the result the skill describes directly as project files (HTML/CSS/JS, three.js, GSAP) that play in the Xynn preview, following the skill's look, timing and rules.`
      : "";
    const refs = skill.references.map((r) => `--- reference: ${r.path} ---\n${r.text}`).join("\n");
    const block = `
=== PLUGIN SKILL: ${skill.name} (from ${plugin.name}) — follow it for this request ===${scripts}
${skill.instructions}
${refs}
=== END PLUGIN SKILL ===
`;
    if (out.length + block.length > MAX_SECTION) {
      out += `\n(Skill ${skill.name} terlalu panjang untuk dimuat bersama skill lain.)\n`;
      continue;
    }
    out += block;
  }
  return out;
}
