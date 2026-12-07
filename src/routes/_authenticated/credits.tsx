import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Gift } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { AppNav } from "@/components/xynn/AppNav";
import { CountUp } from "@/components/xynn/charts";
import { todayUtc, transactionsQuery, useCredits } from "@/components/xynn/data";
import { supabase } from "@/integrations/supabase/client";
import { DAILY_BONUS, MODELS, NEW_USER_BONUS } from "@/lib/catalog";

export const Route = createFileRoute("/_authenticated/credits")({
  head: () => ({ meta: [{ title: "Kredit — XYNN AI" }, { name: "description", content: "Saldo, bonus, dan riwayat kredit XYNN AI." }] }),
  component: Credits,
});

const KIND: Record<string, string> = { build: "Build", refund: "Pengembalian", daily_bonus: "Bonus harian", new_user_bonus: "Bonus pengguna baru" };

function Credits() {
  const credits = useCredits();
  const tx = useQuery(transactionsQuery);
  const queryClient = useQueryClient();
  const claimed = credits.data?.last_daily_bonus === todayUtc();
  const claim = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("claim_daily_bonus");
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(`+${DAILY_BONUS} kredit bonus harian.`);
      void queryClient.invalidateQueries({ queryKey: ["credits"] });
      void queryClient.invalidateQueries({ queryKey: ["transactions"] });
    },
    onError: () => toast.error("Bonus hari ini sudah diklaim."),
  });
  return (
    <div className="min-h-screen bg-background">
      <AppNav />
      <main className="mx-auto max-w-[1280px] space-y-8 px-4 py-10">
        <h1 className="text-4xl font-extrabold">Kredit</h1>
        <div className="grid gap-4 lg:grid-cols-3">
          <section className="rounded-2xl bg-navy p-6 text-navy-foreground">
            <p className="label-mono opacity-70">Credit balance</p>
            <CountUp key={credits.data?.balance} value={credits.data?.balance ?? 0} className="mt-2 block font-display text-6xl font-extrabold tabular-nums" />
            <p className="mt-2 text-sm opacity-80">Bonus pengguna baru: {NEW_USER_BONUS} kredit.</p>
          </section>
          <section className="rounded-2xl border bg-card p-6 shadow-float">
            <p className="label-mono text-muted-foreground">Daily bonus</p>
            <p className="mt-2 font-display text-3xl font-extrabold">+{DAILY_BONUS} kredit / hari</p>
            <Button className="mt-4" disabled={claimed || claim.isPending} onClick={() => claim.mutate()}><Gift /> {claimed ? "Sudah diklaim hari ini" : "Klaim bonus"}</Button>
          </section>
          <section className="rounded-2xl border bg-card p-6 shadow-float">
            <p className="label-mono text-muted-foreground">Biaya per build</p>
            <ul className="mt-2 space-y-1 text-sm">
              {MODELS.flatMap((m) => m.modes.map((x) => (
                <li key={`${m.id}-${x.id}`} className="flex justify-between gap-3"><span className="truncate">{m.name} · {x.name}</span><span className="font-mono tabular-nums">{x.cost}</span></li>
              )))}
            </ul>
          </section>
        </div>

        <section className="rounded-2xl border border-dashed p-6">
          <p className="label-mono text-primary">Subscription · promo khusus pengguna baru</p>
          <p className="mt-2 font-display text-3xl font-extrabold">GPT-6 ASTRA — RP270.000</p>
          <p className="mt-1 text-sm text-muted-foreground">Khusus pengguna baru. Isi paket dan ketentuannya belum ditetapkan, dan pembayaran belum terhubung.</p>
          <Button className="mt-4" disabled>Not connected — pembayaran belum tersedia</Button>
        </section>

        <section>
          <h2 className="text-2xl font-bold">Riwayat penggunaan & transaksi</h2>
          <ul className="mt-4 divide-y rounded-2xl border bg-card">
            {(tx.data ?? []).map((t) => (
              <li key={t.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium">{KIND[t.kind] ?? t.kind}</p>
                  <p className="truncate text-xs text-muted-foreground">{t.description} · {new Date(t.created_at).toLocaleString("id-ID")}</p>
                </div>
                <div className="shrink-0 text-right font-mono tabular-nums">
                  <p className={t.amount < 0 ? "text-destructive" : "text-success"}>{t.amount > 0 ? "+" : ""}{t.amount}</p>
                  <p className="text-xs text-muted-foreground">saldo {t.balance_after}</p>
                </div>
              </li>
            ))}
            {tx.data && tx.data.length === 0 ? <li className="p-4 text-sm text-muted-foreground">Belum ada transaksi.</li> : null}
          </ul>
        </section>
      </main>
    </div>
  );
}
