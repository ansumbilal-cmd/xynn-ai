import { describe, expect, it } from "vitest";
import { routeGeminiSkills, splitVault, vaultSection } from "@/lib/gemini-skills";
import { withAttachments } from "@/lib/run";
import { getTool } from "@/lib/catalog";

const skill = "Buat game web dashboard, perbaiki error three. Gaya: kartun pastel, outline hitam.";

describe("Skill Vault", () => {
  it("splits the vault from the request and keeps other attachments", () => {
    const prompt = withAttachments("Buat film pendek anak main bola", [
      { name: "catatan.txt", content: "nama tokoh Bima" },
      { name: "vault-instruction.md", content: skill },
    ]);
    const { request, vault } = splitVault(prompt);
    expect(vault).toBe(skill);
    expect(request).toContain("Buat film pendek anak main bola");
    expect(request).toContain("nama tokoh Bima");
    expect(request).not.toContain("kartun pastel");
  });

  it("leaves a prompt without a vault untouched", () => {
    expect(splitVault("Buat landing page")).toEqual({ request: "Buat landing page", vault: null });
  });

  it("does not let words inside the skill switch on built-in skills", () => {
    const tool = getTool("motion-designer")!;
    const prompt = withAttachments("Buat film pendek", [{ name: "vault-instruction.md", content: skill }]);
    const fromAll = routeGeminiSkills(tool, prompt, false).map((s) => s.id);
    const fromRequest = routeGeminiSkills(tool, splitVault(prompt).request, false).map((s) => s.id);
    expect(fromAll).toContain("web-dev");
    expect(fromRequest).not.toContain("web-dev");
    expect(fromRequest).not.toContain("game-dev");
  });

  it("puts the user's skill above the built-in rules", () => {
    const section = vaultSection(skill);
    expect(section).toContain("HIGHEST PRIORITY");
    expect(section).toContain(skill);
  });
});
