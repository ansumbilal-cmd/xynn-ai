import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Brain, Loader2, Trash2, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { clearMemories, deleteMemory, listMemories } from "@/lib/memory.functions";
import type { MemoryKind } from "@/lib/memory";
import { cn } from "@/lib/utils";

const KIND_LABEL: Record<MemoryKind, string> = {
  preference: "Preferensi",
  architecture: "Arsitektur",
  bugfix: "Bugfix",
  decision: "Keputusan",
};

/** "/mem" and "/mem-clear": the project's long-term memory, shown above the message box. Free, no model call. */
export function MemoryPanel(props: {
  projectId: string;
  /** Open straight on the "delete everything?" question (from /mem-clear). */
  confirmClear: boolean;
  onClose: () => void;
}) {
  const { projectId } = props;
  const qc = useQueryClient();
  const listFn = useServerFn(listMemories);
  const clearFn = useServerFn(clearMemories);
  const deleteFn = useServerFn(deleteMemory);
  const [confirming, setConfirming] = useState(props.confirmClear);
  const [busy, setBusy] = useState<string | null>(null);
  const key = ["memories", projectId];
  const { data, isLoading, isError } = useQuery({
    queryKey: key,
    queryFn: () => listFn({ data: { projectId } }),
  });
  const items = data?.memories ?? [];

  async function clearAll() {
    setBusy("all");
    try {
      await clearFn({ data: { projectId } });
      await qc.invalidateQueries({ queryKey: key });
      setConfirming(false);
      toast.success("Memori proyek dihapus. AI mulai dari konteks kosong.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Memori gagal dihapus.");
    } finally {
      setBusy(null);
    }
  }

  async function removeOne(id: string) {
    setBusy(id);
    try {
      await deleteFn({ data: { id } });
      await qc.invalidateQueries({ queryKey: key });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Memori gagal dihapus.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-label="Memori proyek" className="mb-1.5 rounded-xl border bg-card p-2 text-xs">
      <header className="mb-1.5 flex items-center gap-2">
        <Brain className="size-3.5 text-primary" aria-hidden />
        <span className="font-medium">Memori proyek</span>
        <span className="text-muted-foreground">· gratis, tanpa potong kredit</span>
        <button
          type="button"
          onClick={props.onClose}
          className="ml-auto rounded p-0.5 text-muted-foreground hover:text-foreground"
          aria-label="Tutup memori"
        >
          <X className="size-3.5" />
        </button>
      </header>

      {isLoading ? (
        <p className="flex items-center gap-1.5 px-1 py-2 text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" /> Memuat memori…
        </p>
      ) : isError ? (
        <p className="px-1 py-2 text-destructive">Memori gagal dimuat. Coba lagi sebentar.</p>
      ) : data && !data.ready ? (
        <p className="px-1 py-2 text-muted-foreground">
          Memori jangka panjang belum aktif: tabel <code>project_memories</code> belum dibuat di
          database.
        </p>
      ) : items.length === 0 ? (
        <p className="px-1 py-2 text-muted-foreground">
          Belum ada memori. Setelah build atau chat yang memutuskan sesuatu (gaya, arsitektur,
          perbaikan bug), AI menyimpan intinya di sini dan memakainya di sesi berikutnya.
        </p>
      ) : (
        <ul className="max-h-48 space-y-1 overflow-y-auto">
          {items.map((m) => (
            <li
              key={m.id}
              className="group grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-2 rounded-lg px-1.5 py-1 hover:bg-secondary"
            >
              <span className="mt-px rounded-full bg-primary/15 px-1.5 py-px font-mono text-[9px] font-semibold uppercase text-primary">
                {KIND_LABEL[m.kind] ?? m.kind}
              </span>
              <span className="min-w-0 break-words">{m.summary}</span>
              <button
                type="button"
                onClick={() => void removeOne(m.id)}
                disabled={busy !== null}
                className="rounded p-0.5 text-muted-foreground opacity-60 hover:text-destructive group-hover:opacity-100"
                aria-label="Hapus memori ini"
              >
                {busy === m.id ? (
                  <Loader2 className="size-3 animate-spin" />
                ) : (
                  <Trash2 className="size-3" />
                )}
              </button>
            </li>
          ))}
        </ul>
      )}

      {data?.ready && (items.length > 0 || confirming) ? (
        <footer
          className={cn(
            "mt-1.5 flex items-center gap-2 border-t pt-1.5",
            confirming && "text-destructive",
          )}
        >
          {confirming ? (
            <>
              <span className="min-w-0 flex-1">
                {items.length
                  ? `Hapus semua ${items.length} memori? AI akan lupa konteks proyek ini.`
                  : "Tidak ada memori untuk dihapus."}
              </span>
              <button
                type="button"
                onClick={() => setConfirming(false)}
                className="rounded-lg border px-2 py-0.5 text-foreground hover:bg-secondary"
              >
                Batal
              </button>
              {items.length ? (
                <button
                  type="button"
                  onClick={() => void clearAll()}
                  disabled={busy !== null}
                  className="rounded-lg bg-destructive px-2 py-0.5 text-destructive-foreground hover:opacity-90"
                >
                  {busy === "all" ? "Menghapus…" : "Hapus semua"}
                </button>
              ) : null}
            </>
          ) : (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className="ml-auto rounded-lg px-2 py-0.5 text-muted-foreground hover:bg-secondary hover:text-destructive"
            >
              Reset memori…
            </button>
          )}
        </footer>
      ) : null}
    </section>
  );
}
