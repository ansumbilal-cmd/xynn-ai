import { Link, createFileRoute, notFound } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { AppNav } from "@/components/xynn/AppNav";
import { Composer } from "@/components/xynn/Composer";
import { CATEGORIES, getTool } from "@/lib/catalog";

export const Route = createFileRoute("/_authenticated/tools/$toolId")({
  loader: ({ params }) => {
    const tool = getTool(params.toolId);
    if (!tool || tool.kind === "soon") throw notFound();
    return { name: tool.name };
  },
  head: ({ loaderData }) => ({ meta: [{ title: `${loaderData?.name ?? "Tool"} — XYNN AI` }] }),
  notFoundComponent: () => (
    <div className="grid min-h-screen place-items-center p-6 text-center">
      <div>
        <h1 className="text-2xl font-bold">Tool ini belum tersedia</h1>
        <Link to="/tools" className="mt-3 inline-block text-primary hover:underline">Kembali ke daftar tools</Link>
      </div>
    </div>
  ),
  errorComponent: () => <p className="p-6">Halaman tool gagal dimuat.</p>,
  component: ToolPage,
});

function ToolPage() {
  const { toolId } = Route.useParams();
  const tool = getTool(toolId);
  if (!tool) return null;
  const category = CATEGORIES.find((c) => c.id === tool.category);
  return (
    <div className="min-h-screen bg-background">
      <AppNav />
      <div className="dot-grid border-b">
        <div className="mx-auto max-w-[1280px] px-4 py-10">
          <Link to="/tools" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Semua tools</Link>
          <p className="label-mono mt-4 text-primary">{category?.name}</p>
          <h1 className="mt-1 text-4xl font-extrabold sm:text-5xl">{tool.name}</h1>
          <p className="mt-2 max-w-2xl text-lg text-muted-foreground">{tool.description}</p>
          <p className="label-mono mt-3 text-muted-foreground">Hasil: {tool.kind === "web" ? "file proyek + live preview" : "dokumen teks (notes.md)"}</p>
        </div>
      </div>
      <main className="mx-auto max-w-[1280px] px-4 py-10">
        <Composer key={tool.id} fixedTool={tool.id} />
      </main>
    </div>
  );
}
