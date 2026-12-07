import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { motion } from "motion/react";
import { ArrowRight } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { IDEA_KEY } from "@/components/xynn/Composer";
import { Logo } from "@/components/xynn/Logo";
import { CountUp } from "@/components/xynn/charts";
import { BUILD_STAGES, CATEGORIES, MODELS, TOOLS } from "@/lib/catalog";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "XYNN AI — Your ideas, your creation" },
      { name: "description", content: "AI Creative Studio: pilih GPT-6 Astra atau Google Gemini, pilih mode build, lalu bangun game, website, dan desain." },
      { property: "og:title", content: "XYNN AI — Your ideas, your creation" },
      { property: "og:description", content: "Ayo kembangkan idemu bersama XYNN AI." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  const [idea, setIdea] = useState("");
  const navigate = useNavigate();
  const stats = [
    { n: MODELS.length, l: "Model AI terhubung" },
    { n: TOOLS.filter((t) => t.kind !== "soon").length, l: "Tools siap pakai" },
    { n: MODELS[0]?.modes.length ?? 0, l: "Mode build Astra" },
    { n: BUILD_STAGES.length, l: "Tahap build terpantau" },
  ];
  return (
    <div className="min-h-screen bg-background">
      <header className="mx-auto flex h-16 max-w-[1280px] items-center justify-between px-4">
        <Logo />
        <Button asChild variant="outline"><Link to="/studio">Masuk ke Studio</Link></Button>
      </header>
      <main>
        <section className="dot-grid grid-drift border-y">
          <div className="mx-auto max-w-[1280px] px-4 py-16 lg:py-24">
            <p className="label-mono text-primary">AI Creative Studio</p>
            <h1 className="mt-3 max-w-4xl text-5xl font-extrabold leading-[1.02] sm:text-6xl lg:text-7xl">
              {["Your ideas,", "your creation."].map((line, i) => (
                <motion.span key={line} className={i === 1 ? "block text-brand" : "block"} initial={{ opacity: 0, y: 28 }} animate={{ opacity: 1, y: 0 }} transition={{ type: "spring", stiffness: 140, damping: 20, delay: i * 0.12 }}>
                  {line}
                </motion.span>
              ))}
            </h1>
            <p className="mt-4 max-w-xl text-lg text-muted-foreground">Ayo kembangkan idemu bersama XYNN AI. Pilih model, pilih mode build, lalu lihat proyek Anda dibangun tahap demi tahap.</p>
            <motion.form
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ type: "spring", stiffness: 140, damping: 20, delay: 0.3 }}
              className="mt-8 max-w-2xl rounded-2xl border bg-card p-3 shadow-float"
              onSubmit={(e) => {
                e.preventDefault();
                if (idea.trim()) sessionStorage.setItem(IDEA_KEY, idea.trim());
                void navigate({ to: "/studio" });
              }}
            >
              <label htmlFor="hero-idea" className="sr-only">Ide Anda</label>
              <Textarea id="hero-idea" value={idea} onChange={(e) => setIdea(e.target.value)} rows={3} maxLength={8000} placeholder="Game platformer piksel dengan 3 level…" className="resize-none border-0 text-base shadow-none focus-visible:ring-0" />
              <div className="flex justify-end pt-2">
                <Button type="submit" className="bg-brand text-primary-foreground hover:opacity-90">Start Creating <ArrowRight /></Button>
              </div>
            </motion.form>
          </div>
        </section>

        <section className="mx-auto grid max-w-[1280px] grid-cols-2 gap-6 px-4 py-14 lg:grid-cols-4">
          {stats.map((s) => (
            <div key={s.l}>
              <CountUp value={s.n} className="font-display text-5xl font-extrabold tabular-nums" />
              <p className="mt-1 text-sm text-muted-foreground">{s.l}</p>
            </div>
          ))}
        </section>

        <section className="mx-auto max-w-[1280px] px-4 pb-16">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {CATEGORIES.map((c, i) => (
              <motion.div key={c.id} initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ type: "spring", stiffness: 180, damping: 22, delay: i * 0.06 }} className="rounded-2xl border bg-card p-5 shadow-float">
                <p className="label-mono text-muted-foreground">0{i + 1}</p>
                <h2 className="mt-1 text-xl font-bold">{c.name}</h2>
                <p className="mt-1 text-sm text-muted-foreground">{c.blurb}</p>
              </motion.div>
            ))}
          </div>
          <div className="mt-10 rounded-2xl bg-navy p-6 text-navy-foreground sm:p-8">
            <p className="label-mono opacity-70">Promo khusus pengguna baru</p>
            <p className="mt-2 font-display text-3xl font-extrabold sm:text-4xl">GPT-6 ASTRA — RP270.000</p>
            <p className="mt-1 text-sm opacity-80">Khusus pengguna baru. Pembelian belum bisa dilakukan di sini karena pembayaran belum terhubung.</p>
          </div>
        </section>
      </main>
    </div>
  );
}
