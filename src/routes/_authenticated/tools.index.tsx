import { Link, createFileRoute } from "@tanstack/react-router";
import { motion } from "motion/react";
import { ArrowUpRight, Lock } from "lucide-react";
import { AppNav } from "@/components/xynn/AppNav";
import { CATEGORIES, TOOLS } from "@/lib/catalog";

export const Route = createFileRoute("/_authenticated/tools/")({
  head: () => ({ meta: [{ title: "Creative Tools — XYNN AI" }, { name: "description", content: "Semua tools XYNN AI untuk game, web, desain, dan eksperimen AI." }] }),
  component: Tools,
});

function Tools() {
  return (
    <div className="min-h-screen bg-background">
      <AppNav />
      <main className="mx-auto max-w-[1280px] px-4 py-10">
        <p className="label-mono text-primary">Creative tools</p>
        <h1 className="mt-2 text-4xl font-extrabold sm:text-5xl">Pilih alat kerja Anda.</h1>
        <div className="mt-10 space-y-12">
          {CATEGORIES.map((c, ci) => (
            <section key={c.id} className="grid gap-4 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-8">
              <div>
                <p className="label-mono text-muted-foreground">0{ci + 1}</p>
                <h2 className="text-xl font-bold">{c.name}</h2>
                <p className="mt-1 text-sm text-muted-foreground">{c.blurb}</p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {TOOLS.filter((t) => t.category === c.id).map((t, i) => {
                  const soon = t.kind === "soon";
                  const body = (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="truncate font-display text-base font-bold">{t.name}</h3>
                        {soon ? <Lock className="size-4 shrink-0 text-muted-foreground" /> : <ArrowUpRight className="size-4 shrink-0 text-primary transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />}
                      </div>
                      <p className="mt-1 text-sm text-muted-foreground">{t.description}</p>
                      <p className="label-mono mt-3 text-muted-foreground">{soon ? "Coming soon · belum terhubung" : t.kind === "web" ? "Proyek + live preview" : "Jawaban teks"}</p>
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
                        <Link to="/tools/$toolId" params={{ toolId: t.id }} className="group block h-full rounded-2xl border bg-card p-4 shadow-float transition-colors hover:border-primary">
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
      </main>
    </div>
  );
}
