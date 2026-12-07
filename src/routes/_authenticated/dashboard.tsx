import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { AnimatePresence } from "motion/react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { AppNav } from "@/components/xynn/AppNav";
import { ProjectCard } from "@/components/xynn/ProjectCard";
import { BarChart, CountUp, LineChart } from "@/components/xynn/charts";
import { buildsQuery, projectsQuery, transactionsQuery } from "@/components/xynn/data";
import { supabase } from "@/integrations/supabase/client";
import { CATEGORIES } from "@/lib/catalog";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({ meta: [{ title: "Dashboard — XYNN AI" }, { name: "description", content: "Kelola proyek dan lihat penggunaan kredit." }] }),
  component: Dashboard,
});

function Dashboard() {
  const queryClient = useQueryClient();
  const projects = useQuery(projectsQuery);
  const tx = useQuery(transactionsQuery);
  const builds = useQuery(buildsQuery);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["projects"] });

  const rename = useMutation({
    mutationFn: async (v: { id: string; name: string }) => {
      const { error } = await supabase.from("projects").update({ name: v.name }).eq("id", v.id);
      if (error) throw error;
    },
    onSuccess: refresh,
    onError: () => toast.error("Gagal mengganti nama."),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("projects").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Proyek dihapus.");
      void refresh();
    },
    onError: () => toast.error("Gagal menghapus proyek."),
  });

  const days = Array.from({ length: 7 }, (_, i) => new Date(Date.now() - (6 - i) * 86400000).toISOString().slice(0, 10));
  const usage = days.map((d) => ({
    label: d.slice(5),
    value: (tx.data ?? []).filter((t) => t.created_at.slice(0, 10) === d && t.kind === "build").reduce((n, t) => n - t.amount, 0),
  }));
  const byCategory = CATEGORIES.map((c) => ({ label: c.name, value: (projects.data ?? []).filter((p) => p.category === c.id).length }));

  return (
    <div className="min-h-screen bg-background">
      <AppNav />
      <main className="mx-auto max-w-[1280px] space-y-8 px-4 py-10">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h1 className="text-4xl font-extrabold">Dashboard</h1>
          <Button asChild><Link to="/studio"><Plus /> Create New Project</Link></Button>
        </div>
        <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <section className="rounded-2xl border bg-card p-5 shadow-float">
            <p className="label-mono text-muted-foreground">Kredit terpakai untuk build · 7 hari terakhir</p>
            <LineChart data={usage} />
            <div className="flex justify-between font-mono text-[0.625rem] text-muted-foreground">{usage.map((u) => <span key={u.label}>{u.label}</span>)}</div>
          </section>
          <section className="rounded-2xl border bg-card p-5 shadow-float">
            <div className="grid grid-cols-2 gap-3">
              <div><CountUp value={projects.data?.length ?? 0} className="font-display text-4xl font-extrabold" /><p className="text-xs text-muted-foreground">Proyek</p></div>
              <div><CountUp value={builds.data?.length ?? 0} className="font-display text-4xl font-extrabold" /><p className="text-xs text-muted-foreground">Build</p></div>
            </div>
            <p className="label-mono mb-3 mt-5 text-muted-foreground">Proyek per kategori</p>
            <BarChart data={byCategory} />
          </section>
        </div>
        <section>
          <h2 className="text-2xl font-bold">Saved Projects</h2>
          {projects.data && projects.data.length === 0 ? (
            <p className="mt-4 rounded-2xl border border-dashed p-6 text-sm text-muted-foreground">Belum ada proyek tersimpan.</p>
          ) : null}
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <AnimatePresence>
              {(projects.data ?? []).map((p) => (
                <ProjectCard
                  key={p.id}
                  project={p}
                  actions={
                    <>
                      <Button variant="ghost" size="sm" onClick={() => {
                        const name = window.prompt("Nama proyek baru", p.name)?.trim();
                        if (name) rename.mutate({ id: p.id, name: name.slice(0, 80) });
                      }}><Pencil /> Rename</Button>
                      <Button variant="ghost" size="sm" className="ml-auto text-destructive" onClick={() => {
                        if (window.confirm(`Hapus "${p.name}" beserta semua filenya?`)) remove.mutate(p.id);
                      }}><Trash2 /> Delete</Button>
                    </>
                  }
                />
              ))}
            </AnimatePresence>
          </div>
        </section>
      </main>
    </div>
  );
}
