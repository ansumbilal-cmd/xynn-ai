import { unzipSync, strFromU8 } from "fflate";
import { useState, useEffect } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { motion } from "motion/react";
import { ArrowUpRight, Lock, ShieldCheck, Sparkles, Upload, CheckCircle2, FileText, Sliders } from "lucide-react";
import { AppNav } from "@/components/xynn/AppNav";
import { Button } from "@/components/ui/button";
import { CATEGORIES, TOOLS } from "@/lib/catalog";
import { GEMINI_SKILLS } from "@/lib/gemini-skills";

export const Route = createFileRoute("/_authenticated/tools/")({
  head: () => ({
    meta: [
      { title: "Creative Tools & Skill Vault — XYNN AI" },
      { name: "description", content: "Katalog Creative Tools dan Brankas Skill AI XYNN Studio." },
    ],
  }),
  component: ToolsPage,
});

const VAULT_STORAGE_KEY = "xynn:custom_vault_instruction";

function ToolsPage() {
  const [tab, setTab] = useState<"tools" | "vault">("tools");
  const [customVault, setCustomVault] = useState("");
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [vaultNote, setVaultNote] = useState("");

  useEffect(() => {
    const saved = localStorage.getItem(VAULT_STORAGE_KEY);
    if (saved) setCustomVault(saved);
  }, []);

  function handleSaveVault() {
    localStorage.setItem(VAULT_STORAGE_KEY, customVault);
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 2500);
  }

    async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    // Jika file ZIP (.zip)
    if (file.name.endsWith(".zip") || file.type.includes("zip")) {
      try {
        const buffer = await file.arrayBuffer();
        const unzipped = unzipSync(new Uint8Array(buffer));
        let extractedText = "";
        const skipped: string[] = [];
        let read = 0;

        // Every text file goes in whole: cutting a skill file in the middle loses the rules at its end.
        for (const [relativePath, fileData] of Object.entries(unzipped)) {
          if (relativePath.startsWith("__MACOSX/") || relativePath.includes(".DS_Store") || relativePath.endsWith("/")) {
            continue;
          }
          const text = strFromU8(fileData);
          if (text.includes("\u0000")) {
            skipped.push(relativePath.split("/").pop() ?? relativePath);
            continue;
          }
          read += 1;
          extractedText += `\n\n=== FILE: ${relativePath} ===\n${text}`;
        }
        // Images, 3D models, fonts and audio cannot travel as text, so the AI never sees them: say which ones.
        setVaultNote(
          `${read} file teks dibaca dari ${file.name}.` +
            (skipped.length
              ? ` ${skipped.length} file bukan teks tidak bisa dibaca AI: ${skipped.slice(0, 8).join(", ")}${skipped.length > 8 ? ", …" : ""}.`
              : ""),
        );

        if (extractedText.trim()) {
          const combined = customVault ? `${customVault}${extractedText}` : extractedText.trim();
          setCustomVault(combined);
          localStorage.setItem(VAULT_STORAGE_KEY, combined);
          setSavedSuccess(true);
          setTimeout(() => setSavedSuccess(false), 2500);
        }
      } catch (err) {
        console.error("Gagal membaca zip:", err);
      }
      return;
    }

    // Jika file teks biasa (.md, .txt, .json)
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (content) {
        const combined = customVault ? `${customVault}\n\n=== FILE: ${file.name} ===\n${content}` : content;
        setCustomVault(combined);
        localStorage.setItem(VAULT_STORAGE_KEY, combined);
        setSavedSuccess(true);
        setTimeout(() => setSavedSuccess(false), 2500);
      }
    };
    reader.readAsText(file);
  }

  return (
    <div className="min-h-screen bg-background pb-20">
      <AppNav />
      <main className="mx-auto max-w-[1280px] px-4 py-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="label-mono text-primary">XYNN AI ECOSYSTEM</p>
            <h1 className="mt-1 text-3xl font-extrabold sm:text-4xl">
              {tab === "tools" ? "Pilih alat kerja Anda." : "Brankas Skill & Instruksi AI"}
            </h1>
          </div>

          {/* Tab Switcher */}
          <div className="inline-flex rounded-full border bg-card p-1 shadow-float">
            <button
              onClick={() => setTab("tools")}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
                tab === "tools" ? "bg-primary text-primary-foreground shadow" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Creative Tools
            </button>
            <button
              onClick={() => setTab("vault")}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
                tab === "vault" ? "bg-primary text-primary-foreground shadow" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <ShieldCheck className="size-3.5" />
              Skill Vault V3.8
            </button>
          </div>
        </div>

        {tab === "tools" ? (
          /* TAB 1: CREATIVE TOOLS CATALOG */
          <div className="mt-8 space-y-12">
            {CATEGORIES.map((c, ci) => (
              <section key={c.id} className="grid gap-4 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-8">
                <div>
                  <p className="label-mono text-muted-foreground">0{ci + 1}</p>
                  <h2 className="text-xl font-bold">{c.name}</h2>
                  <p className="mt-1 text-sm text-muted-foreground">{c.blurb}</p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {c.id === "design" ? (
                    <Link
                      to="/animation"
                      className="group block h-full rounded-2xl border border-primary/40 bg-card p-4 shadow-float transition-colors hover:border-primary"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="truncate font-display text-base font-bold">Animation Studio</h3>
                        <ArrowUpRight className="size-4 shrink-0 text-primary transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                      </div>
                      <p className="mt-1 text-sm text-muted-foreground">Animasi 3D 9:16 dari SceneSpec, render MP4, dan review AI.</p>
                      <p className="label-mono mt-3 text-muted-foreground">Studio · MP4 1080×1920</p>
                    </Link>
                  ) : null}
                  {TOOLS.filter((t) => t.category === c.id).map((t, i) => {
                    const soon = t.kind === "soon";
                    const body = (
                      <>
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="truncate font-display text-base font-bold">{t.name}</h3>
                          {soon ? (
                            <Lock className="size-4 shrink-0 text-muted-foreground" />
                          ) : (
                            <ArrowUpRight className="size-4 shrink-0 text-primary transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                          )}
                        </div>
                        <p className="mt-1 text-sm text-muted-foreground">{t.description}</p>
                        <p className="label-mono mt-3 text-muted-foreground">
                          {soon ? "Coming soon · belum terhubung" : t.kind === "web" ? "Proyek + live preview" : "Jawaban teks"}
                        </p>
                      </>
                    );
                    return (
                      <motion.div
                        key={t.id}
                        initial={{ opacity: 0, y: 14 }}
                        whileInView={{ opacity: 1, y: 0 }}
                        viewport={{ once: true }}
                        transition={{ type: "spring", stiffness: 200, damping: 24, delay: i * 0.04 }}
                      >
                        {soon ? (
                          <div className="h-full rounded-2xl border border-dashed bg-secondary/40 p-4 opacity-70">{body}</div>
                        ) : (
                          <Link
                            to="/tools/$toolId"
                            params={{ toolId: t.id }}
                            className="group block h-full rounded-2xl border bg-card p-4 shadow-float transition-colors hover:border-primary"
                          >
                            {body}
                          </Link>
                        )}
                      </motion.div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        ) : (
          /* TAB 2: SKILL VAULT & CUSTOM INSTRUCTIONS */
          <div className="mt-8 space-y-8">
            <section className="rounded-2xl border bg-card p-6 shadow-float">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="flex items-center gap-2 text-lg font-bold">
                    <FileText className="size-5 text-primary" />
                    Brankas Instruksi Kustom (.md / Dokumen)
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Unggah file markdown (.md) atau tempel instruksi khusus agar dibaca oleh AI (Gemini, Astra, dll.) saat membuat proyek.
                  </p>
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border bg-secondary px-4 py-2 text-xs font-semibold hover:border-primary transition-colors">
                  <Upload className="size-3.5" />
                   Upload Vault (.md / .zip)
                  <input type="file" accept=".md,.txt,.json,.zip" onChange={handleFileUpload} className="hidden" />
               </label>
              </div>

              <textarea
                value={customVault}
                onChange={(e) => setCustomVault(e.target.value)}
                placeholder="Contoh: Selalu gunakan palet warna dark navy #0A0D14 dan buat karakter kartun dengan outline tebal 3px..."
                rows={5}
                className="mt-4 w-full rounded-xl border bg-background p-3 font-mono text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
              />

              <div className="mt-3 flex items-center justify-between">
                <span className="text-[11px] text-muted-foreground">
                  {customVault.length ? `${customVault.length.toLocaleString("id-ID")} karakter tersimpan di brankas.` : "Brankas kustom kosong."}
                  {customVault.length > 150000 && " Terlalu panjang: pesan dibatasi 200.000 karakter, jadi kurangi isi brankas."}
                  {vaultNote && <span className="block">{vaultNote}</span>}
                </span>
                <Button size="sm" onClick={handleSaveVault} className="h-8 gap-1.5 rounded-full text-xs">
                  {savedSuccess ? <CheckCircle2 className="size-3.5 text-emerald-400" /> : <Sliders className="size-3.5" />}
                  {savedSuccess ? "Tersimpan!" : "Simpan ke Brankas"}
                </Button>
              </div>
            </section>

            {/* DAFTAR SKILL SPESIALIS V3.8 */}
            <section>
              <h2 className="text-lg font-bold">Modul Spesialis Terpasang (Master Vault V3.8)</h2>
              <p className="text-xs text-muted-foreground">Skill bawaan yang otomatis dipanggil oleh Orchestrator saat kamu mengetik prompt.</p>

              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {Object.values(GEMINI_SKILLS).map((skill) => (
                  <div key={skill.id} className="flex flex-col justify-between rounded-2xl border bg-card p-4 shadow-float">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-400">
                          <Sparkles className="size-3" />
                          Aktif
                        </span>
                        <span className="label-mono text-[10px] text-muted-foreground">{skill.id}</span>
                      </div>
                      <h3 className="mt-2 text-sm font-bold">{skill.name}</h3>
                      <p className="mt-1 line-clamp-3 font-mono text-[11px] text-muted-foreground leading-relaxed whitespace-pre-line">
                        {skill.instructions}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
                }
                                                                
