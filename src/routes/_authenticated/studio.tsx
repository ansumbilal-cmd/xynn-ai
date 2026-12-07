import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { motion } from "motion/react";
import { AppNav } from "@/components/xynn/AppNav";
import { Composer } from "@/components/xynn/Composer";
import { ProjectCard } from "@/components/xynn/ProjectCard";
import { buildsQuery, projectsQuery, timeAgo } from "@/components/xynn/data";
import { getMode, getModel } from "@/lib/catalog";

export const Route = createFileRoute("/_authenticated/studio")({
  head: () => ({ meta: [{ title: "Studio — XYNN AI" }, { name: "description", content: "Mulai proyek baru: tulis ide, pilih model, tool, dan mode build." }] }),
  component: Studio,
});

function Studio() {
  const projects = useQuery(projectsQuery);
  const builds = useQuery(buildsQuery);
  const names = new Map((projects.data ?? []).map((p) => [p.id, p.name]));
  return (
    <div className="min-h-screen bg-background">
      <AppNav />
      <div className="dot-grid border-b">
        <div className="mx-auto max-w-[1280px] px-4 py-12 lg:py-16">
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="label-mono text-primary">Idea workspace</motion.p>
          <h1 className="mt-2 max-w-3xl text-4xl font-extrabold leading-[1.05] sm:text-5xl lg:text-6xl">
            {"What would you like to create today?".split(" ").map((w, i) => (
              <motion.span key={i} className="mr-[0.25em] inline-block" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ type: "spring", stiffness: 180, damping: 20, delay: i * 0.05 }}>
                {w}
              </motion.span>
            ))}
          </h1>
          <p className="mt-3 text-lg text-muted-foreground">Turn your ideas into reality with XYNN AI.</p>
        </div>
      </div>
      <main className="mx-auto max-w-[1280px] space-y-16 px-4 py-10">
        <Composer />

        <section>
          <div className="flex items-end justify-between gap-3">
            <h2 className="text-2xl font-bold">Recent Projects</h2>
            <Link to="/dashboard" className="text-sm font-medium text-primary hover:underline">Semua proyek</Link>
          </div>
          {projects.data && projects.data.length === 0 ? (
            <p className="mt-4 rounded-2xl border border-dashed p-6 text-sm text-muted-foreground">Belum ada proyek. Tulis ide di atas untuk membuat yang pertama.</p>
          ) : (
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {(projects.data ?? []).slice(0, 4).map((p) => <ProjectCard key={p.id} project={p} />)}
            </div>
          )}
        </section>

        <section>
          <h2 className="text-2xl font-bold">Project History</h2>
          {builds.data && builds.data.length === 0 ? (
            <p className="mt-4 rounded-2xl border border-dashed p-6 text-sm text-muted-foreground">Riwayat build akan muncul di sini.</p>
          ) : (
            <ul className="mt-4 divide-y rounded-2xl border bg-card">
              {(builds.data ?? []).slice(0, 8).map((b) => (
                <li key={b.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 text-sm">
                  <div className="min-w-0">
                    <Link to="/workspace/$projectId" params={{ projectId: b.project_id }} className="block truncate font-medium hover:text-primary">
                      {names.get(b.project_id) ?? "Proyek"}
                    </Link>
                    <p className="truncate text-xs text-muted-foreground">{b.prompt}</p>
                  </div>
                  <div className="shrink-0 text-right text-xs text-muted-foreground">
                    <p className="font-mono">{getModel(b.model)?.name} · {getMode(b.model, b.build_mode)?.name}</p>
                    <p>{b.status === "running" ? "berjalan" : b.status === "failed" ? "gagal" : "selesai"} · {timeAgo(b.started_at)}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
