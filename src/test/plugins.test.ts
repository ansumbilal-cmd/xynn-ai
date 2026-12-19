import { describe, expect, it } from "vitest";
import {
  analyzePlugin,
  parseFrontmatter,
  parseGithubUrl,
  type PluginFile,
} from "@/lib/plugins/adapter";
import { pluginSection, selectSkills } from "@/lib/plugins/engine";

const skillMd = (name: string, desc: string, body = "Steps here.") =>
  `---\nname: ${name}\ndescription: ${desc}\n---\n\n# /${name}\n${body}\nRun \`python3 "$SKILL_DIR/build.py" spec.json\`.`;

const repo: PluginFile[] = [
  {
    path: "repo-main/.claude-plugin/plugin.json",
    size: 100,
    text: JSON.stringify({
      name: "animation-skills",
      version: "1.2.0",
      description: "Animations for reels",
      author: { name: "Artem" },
    }),
  },
  {
    path: "repo-main/skills/roblox/SKILL.md",
    size: 300,
    text: skillMd("roblox", "Makes a Roblox style blocky city animation"),
  },
  { path: "repo-main/skills/roblox/build.py", size: 900, text: "print(1)" },
  { path: "repo-main/skills/roblox/template.html", size: 50, text: "<html></html>" },
  {
    path: "repo-main/skills/kurzgesagt/SKILL.md",
    size: 300,
    text: skillMd("kurzgesagt", "Flat vector space explainer with planets"),
  },
  {
    path: "repo-main/kit/package.json",
    size: 80,
    text: JSON.stringify({ dependencies: { three: "0.169.0", playwright: "1.49.1" } }),
  },
  { path: "repo-main/docs/all.gif", size: 8_000_000 },
];

describe("Universal Plugin Adapter", () => {
  it("reads a Claude-style skill repo into one shared plugin", () => {
    const p = analyzePlugin(repo, { source: "github", sourceUrl: "https://github.com/a/b" });
    expect(p.name).toBe("animation-skills");
    expect(p.version).toBe("1.2.0");
    expect(p.author).toBe("Artem");
    expect(p.skills.map((s) => s.id).sort()).toEqual(["kurzgesagt", "roblox"]);
    const roblox = p.skills.find((s) => s.id === "roblox")!;
    expect(roblox.localScripts).toContain("build.py");
    expect(roblox.references.map((r) => r.path)).toEqual(["template.html"]);
    expect(p.tools.map((t) => t.runtime)).toContain("python");
    expect(p.compatibility).toBe("partial");
    expect(p.dependencies.find((d) => d.name === "three")?.provided).toBe(true);
    expect(p.dependencies.find((d) => d.name === "playwright")?.provided).toBe(false);
  });

  it("marks code-only plugins as unsupported instead of pretending", () => {
    const p = analyzePlugin([{ path: "main.py", size: 10, text: "x=1" }], {
      source: "zip",
      fallbackName: "x",
    });
    expect(p.compatibility).toBe("unsupported");
    expect(p.skills).toHaveLength(0);
  });

  it("parses frontmatter and GitHub links", () => {
    expect(parseFrontmatter('---\nname: a\ndescription: "b c"\n---\nbody').data).toEqual({
      name: "a",
      description: "b c",
    });
    expect(parseGithubUrl("artemnovitckii/claude-animation-skills")).toMatchObject({
      owner: "artemnovitckii",
      repo: "claude-animation-skills",
    });
    expect(parseGithubUrl("https://github.com/o/r/tree/main/skills/roblox")).toEqual({
      owner: "o",
      repo: "r",
      ref: "main",
      path: "skills/roblox",
    });
    expect(parseGithubUrl("https://gitlab.com/o/r")).toBeNull();
  });
});

describe("Shared plugin engine", () => {
  const p = analyzePlugin(repo, { source: "github" });

  it("loads a skill only when the request names it", () => {
    expect(selectSkills([p], "bikin landing page toko kopi")).toHaveLength(0);
    expect(
      selectSkills([p], "/roblox cerita kota dilarang ngomong S").map((s) => s.skill.id),
    ).toEqual(["roblox"]);
  });

  it("gives every model the same section, with an honest note about scripts", () => {
    const section = pluginSection([p], "buat video roblox 45 detik");
    expect(section).toContain("INSTALLED PLUGINS");
    expect(section).toContain("PLUGIN SKILL: roblox");
    expect(section).toContain("cannot run those scripts");
    expect(section).not.toContain("PLUGIN SKILL: kurzgesagt");
  });

  it("is empty when plugins are off", () => {
    expect(pluginSection([{ ...p, enabled: false }], "/roblox")).toBe("");
  });
});
