import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { motion } from "motion/react";
import { ArrowRight, Mic, Plus } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { IDEA_KEY } from "@/components/xynn/Composer";
import { Logo } from "@/components/xynn/Logo";
import { MainMenu } from "@/components/xynn/MainMenu";
import { CountUp } from "@/components/xynn/charts";
import { BUILD_STAGES, CATEGORIES, MODELS, TOOLS } from "@/lib/catalog";
import { cn } from "@/lib/utils";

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

interface Recognizer {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  start(): void;
  stop(): void;
}

function Index() {
  const [idea, setIdea] = useState("");
  const [listening, setListening] = useState(false);
  const rec = useRef<Recognizer | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  const stats = [
    { n: MODELS.length, l: "Model AI terhubung" },
    { n: TOOLS.filter((t) => t.kind !== "soon").length, l: "Tools siap pakai" },
    { n: MODELS[0]?.modes.length ?? 0, l: "Mode build Astra" },
    { n: BUILD_STAGES.length, l: "Tahap build terpantau" },
  ];

  function toggleMic() {
    if (listening) {
      rec.current?.stop();
      return;
    }
    const w = window as unknown as Record<string, unknown>;
    const Ctor = (w["SpeechRecognition"] ?? w["webkitSpeechRecognition"]) as (new () => Recognizer) | undefined;
    if (!Ctor) {
      toast.error("Browser belum mendukung dikte suara. Coba gunakan Google Chrome.");
      return;
    }
    const r = new Ctor();
    r.lang = "id-ID";
    r.continuous = true;
    r.interimResults = false;
    r.onresult = (e) => {
      let said = "";
      for (let i = e.results.length - 1; i < e.results.length; i++) {
        const res = e.results[i];
        if (res?.isFinal) said += res[0]?.transcript ?? "";
      }
      if (said.trim()) {
        setIdea((prev) => (prev ? `${prev} ${said.trim()}` : said.trim()));
      }
    };
    r.onend = () => setListening(false);
    r.onerror = (e) => {
      setListening(false);
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        toast.error("Izin mikrofon ditolak. Izinkan mikrofon di browser.");
      }
    };
    rec.current = r;
    try {
      r.start();
      setListening(true);
    } catch {
      toast.error("Mikrofon tidak bisa dinyalakan.");
    }
  }

  async function handleFile(files: FileList | null) {
    if (!files || files.length === 0) return;
    const f = files[0];
    if (!f) return;
    const text = await f.text();
    if (text.includes("\u0000")) {
      toast.error(`${f.name} bukan file teks.`);
      return;
    }
    const snippet = text.slice(0, 4000);
    const appended = `\n\n[Lampiran: ${f.name}]\n${snippet}`;
    setIdea((prev) => (prev ? `${prev}${appended}` : snippet));
    toast.success(`${f.name} berhasil dilampirkan.`);
    if (fileInput.current) fileInput.current.value = "";
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="mx-auto flex h-16 max-w-[1280px] items-center justify-between px-4">
        <Logo />
        <div className="flex items-center gap-1.5">
          <Button asChild variant="outline"><Link to="/studio">Masuk ke Studio</Link></Button>
          <MainMenu />
        </div>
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
              <div className="flex items-center justify-between border-t border-dashed px-1 pt-3">
                <div className="flex items-center gap-1.5">
                  <input ref={fileInput} type="file" hidden accept=".txt,.md,.html,.css,.js,.ts,.json,.csv,text/*" onChange={(e) => void handleFile(e.target.files)} />
                  <button type="button" aria-label="Lampirkan file teks" onClick={() => fileInput.current?.click()} className="grid size-8 place-items-center rounded-full border text-muted-foreground hover:text-foreground hover:bg-secondary"><Plus className="size-4" /></button>
                  <button type="button" aria-label={listening ? "Hentikan suara" : "Dikte suara"} onClick={toggleMic} className={cn("grid size-8 place-items-center rounded-full border transition-colors", listening ? "border-primary bg-primary text-primary-foreground animate-pulse" : "text-muted-foreground hover:text-foreground hover:bg-secondary")}><Mic className="size-4" /></button>
                </div>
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
            <p className="mt-2 font-display text-3xl font-extrabold sm:text-4xl">GPT-6 ASTRA — RP275.000</p>
            <p className="mt-1 text-sm opacity-80">Khusus pengguna baru. Pembelian belum bisa dilakukan di sini karena pembayaran belum terhubung.</p>
          </div>
        </section>
      </main>
    </div>
  );
}
