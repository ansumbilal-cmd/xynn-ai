import { Link, createFileRoute, notFound } from "@tanstack/react-router";
import type { ErrorComponentProps } from "@tanstack/react-router";
import { getPublication } from "@/lib/publish.functions";

export const Route = createFileRoute("/p/$slug")({
  loader: async ({ params }) => {
    if (!/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(params.slug)) throw notFound();
    const page = await getPublication({ data: { slug: params.slug } });
    if (!page) throw notFound();
    return page;
  },
  head: ({ loaderData }) =>
    loaderData
      ? {
          meta: [
            { title: loaderData.title },
            { name: "description", content: `${loaderData.title} — dibuat dengan XYNN AI.` },
            { property: "og:title", content: loaderData.title },
            { property: "og:description", content: `${loaderData.title} — dibuat dengan XYNN AI.` },
            { property: "og:type", content: "website" },
            { name: "twitter:card", content: "summary" },
          ],
        }
      : { meta: [{ title: "Halaman tidak ditemukan — XYNN AI" }, { name: "robots", content: "noindex" }] },
  component: Published,
  notFoundComponent: () => <Missing text="Halaman ini tidak ada atau sudah tidak dipublikasikan." />,
  errorComponent: ({ error }: ErrorComponentProps) => <Missing text={error instanceof Error ? "Halaman gagal dimuat. Coba lagi sebentar." : "Halaman gagal dimuat."} />,
});

function Missing({ text }: { text: string }) {
  return (
    <div className="grid min-h-dvh place-items-center p-6 text-center">
      <div>
        <h1 className="font-display text-2xl font-bold">XYNN AI</h1>
        <p className="mt-2 text-sm text-muted-foreground">{text}</p>
        <Link to="/" className="mt-4 inline-block text-primary hover:underline">Ke halaman utama</Link>
      </div>
    </div>
  );
}

function Published() {
  const page = Route.useLoaderData();
  return (
    <div className="flex h-dvh flex-col bg-background">
      <iframe title={page.title} sandbox="allow-scripts allow-pointer-lock" srcDoc={page.doc} className="min-h-0 w-full flex-1 border-0 bg-card" />
      {page.banner ? (
        <aside aria-label="Iklan XYNN AI" className="grid shrink-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-t bg-navy px-4 py-2.5 text-navy-foreground">
          <p className="min-w-0 truncate text-sm"><span className="font-semibold">Dibuat dengan XYNN AI</span> <span className="opacity-70">· Your ideas, your creation.</span></p>
          <Link to="/" className="shrink-0 rounded-full bg-brand px-3 py-1.5 text-xs font-semibold text-primary-foreground">Buat punyamu gratis</Link>
        </aside>
      ) : null}
    </div>
  );
}
