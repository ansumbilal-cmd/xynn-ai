import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ExternalLink, Globe, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { supabase } from "@/integrations/supabase/client";
import { publishProject, unpublishProject } from "@/lib/publish.functions";

const SLUG = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;
const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/g, "");

export function PublishSheet({ projectId, name, canPublish, free }: { projectId: string; name: string; canPublish: boolean; free: boolean }) {
  const queryClient = useQueryClient();
  const run = useServerFn(publishProject);
  const stop = useServerFn(unpublishProject);
  const [slug, setSlug] = useState("");
  const pub = useQuery({
    queryKey: ["publication", projectId],
    queryFn: async () => (await supabase.from("publications").select("slug, updated_at").eq("project_id", projectId).maybeSingle()).data,
  });
  useEffect(() => {
    setSlug(pub.data?.slug ?? slugify(name));
  }, [pub.data?.slug, name]);

  const publish = useMutation({
    mutationFn: () => run({ data: { projectId, slug } }),
    onSuccess: (res) => {
      if (!res.ok) toast.error(res.error);
      else toast.success("Sudah tayang. Siapa pun yang punya tautannya bisa membuka.");
      void queryClient.invalidateQueries({ queryKey: ["publication", projectId] });
    },
    onError: () => toast.error("Gagal mempublikasikan. Coba lagi."),
  });
  const remove = useMutation({
    mutationFn: () => stop({ data: { projectId } }),
    onSuccess: () => {
      toast.success("Publikasi dihentikan.");
      void queryClient.invalidateQueries({ queryKey: ["publication", projectId] });
    },
  });
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const valid = SLUG.test(slug);
  const live = pub.data?.slug;

  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button size="sm" className="bg-brand text-primary-foreground hover:opacity-90"><Globe /> Publish</Button>
      </SheetTrigger>
      <SheetContent className="flex w-full flex-col gap-0 overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Publish</SheetTitle>
          <SheetDescription>Tayangkan hasil proyek ini di tautan yang bisa dibuka siapa saja.</SheetDescription>
        </SheetHeader>
        <div className="space-y-4 px-4 pb-6">
          {live ? (
            <div className="rounded-2xl bg-navy p-4 text-navy-foreground">
              <p className="label-mono opacity-70">Sedang tayang</p>
              <a href={`/p/${live}`} target="_blank" rel="noreferrer" className="mt-1 flex items-center gap-1.5 break-all text-sm font-semibold underline">
                {origin}/p/{live} <ExternalLink className="size-3.5 shrink-0" />
              </a>
            </div>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="slug">Alamat halaman</Label>
            <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-1.5">
              <span className="font-mono text-xs text-muted-foreground">/p/</span>
              <Input id="slug" value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} maxLength={40} autoCapitalize="none" spellCheck={false} />
            </div>
            {!valid ? <p className="text-xs text-destructive">3–40 karakter: huruf kecil, angka, dan tanda hubung.</p> : null}
          </div>
          {!canPublish ? <p className="text-xs text-muted-foreground">Belum ada halaman untuk ditayangkan. Jalankan build dulu.</p> : null}
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => publish.mutate()} disabled={!valid || !canPublish || publish.isPending} className="bg-brand text-primary-foreground hover:opacity-90">
              {publish.isPending ? <Loader2 className="animate-spin" /> : null} {live ? "Perbarui tayangan" : "Publish sekarang"}
            </Button>
            {live ? <Button variant="outline" onClick={() => remove.mutate()} disabled={remove.isPending}>Hentikan</Button> : null}
          </div>
          <p className="rounded-xl border p-3 text-xs text-muted-foreground">
            {free ? "Paket Free: halaman tayang menampilkan banner “Dibuat dengan XYNN AI” di bagian bawah. Banner hilang di paket berbayar." : "Paket Anda tayang tanpa banner XYNN AI."}
          </p>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-xl border p-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold">Domain sendiri</p>
              <p className="text-xs text-muted-foreground">Menghubungkan domain milik Anda belum tersedia.</p>
            </div>
            <span className="label-mono shrink-0 rounded-full bg-secondary px-2 py-1 text-[0.625rem]">Coming soon</span>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
