import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AnimatePresence, motion } from "motion/react";
import {
  Check,
  Coins,
  KeyRound,
  Loader2,
  Lock,
  LockOpen,
  Package,
  Sparkles,
  TriangleAlert,
} from "lucide-react";
import { toast } from "sonner";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { activeLabel } from "@/lib/gemini-versions";
import { cn } from "@/lib/utils";
import { setModelChoice } from "@/lib/workspace.functions";
import { MODEL_STATE_KEY, useModelState } from "./data";

type Choice =
  { type: "select"; versionId: string } | { type: "auto" | "default" | "lock" | "unlock" };

const STATUS: Record<string, { text: string; className: string }> = {
  available: { text: "Tersedia", className: "bg-success/15 text-success" },
  deprecated: { text: "Usang", className: "bg-amber-500/15 text-amber-600 dark:text-amber-400" },
  key_only: { text: "Kunci Google saja", className: "bg-violet/15 text-violet" },
  unavailable: { text: "Tidak tersedia", className: "bg-destructive/10 text-destructive" },
};

/** Saves a choice with the same rules as the chat commands, then refreshes every screen that shows the model. */
export function useModelChoice() {
  const save = useServerFn(setModelChoice);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (choice: Choice) => save({ data: choice }),
    onSuccess: (r) => {
      if (r.ok) toast.success(r.message);
      else toast.error(r.message);
      void queryClient.invalidateQueries({ queryKey: MODEL_STATE_KEY });
    },
    onError: () => toast.error("Pilihan model gagal disimpan. Coba lagi."),
  });
}

/** Bottom sheet with every Gemini version: opened by tapping the Google Gemini card or the model label. */
export function GeminiVersionSheet({
  open,
  onOpenChange,
  mode = "standard",
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  mode?: string;
}) {
  const state = useModelState();
  const choose = useModelChoice();
  const s = state.data;
  const prefs = s?.prefs;
  const locked = prefs?.locked ?? false;
  const pending = choose.isPending ? choose.variables : undefined;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="max-h-[88dvh] overflow-y-auto rounded-t-3xl">
        <SheetHeader>
          <SheetTitle>Google Gemini · pilih versi</SheetTitle>
          <SheetDescription>
            Aktif: <span className="font-semibold text-foreground">{activeLabel(s)}</span>
            {locked ? " · dikunci" : ""}. Berlaku untuk Build berikutnya. Koneksi provider tidak
            perlu diulang.
          </SheetDescription>
        </SheetHeader>

        <div className="mx-auto w-full max-w-xl space-y-3 px-4 pb-6">
          {state.isLoading ? (
            <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Mengecek ketersediaan model…
            </p>
          ) : state.isError || !s || !prefs ? (
            <p className="py-6 text-sm text-destructive">
              Status model tidak bisa dimuat. Tutup lalu buka lagi.
            </p>
          ) : (
            <>
              {locked ? (
                <p className="flex items-start gap-2 rounded-xl bg-secondary px-3 py-2 text-xs">
                  <Lock className="mt-0.5 size-3.5 shrink-0" /> Model dikunci. Buka kunci dulu untuk
                  mengganti versi atau memakai AI Otomatis.
                </p>
              ) : null}
              {!s.gatewayListed ? (
                <p className="rounded-xl bg-secondary px-3 py-2 text-xs text-muted-foreground">
                  Daftar model gateway tidak terbaca saat ini, jadi status di bawah berasal dari
                  katalog terakhir yang dicek.
                </p>
              ) : null}

              <div className="grid grid-cols-2 gap-2">
                <OptionCard
                  icon={<Sparkles className="size-4" />}
                  title="AI Otomatis"
                  body="Pilih model sesuai tugas: ringan → Flash-Lite, berat → Hydrogen."
                  active={prefs.selection === "auto"}
                  disabled={locked || choose.isPending}
                  busy={pending?.type === "auto"}
                  onClick={() => choose.mutate({ type: "auto" })}
                />
                <OptionCard
                  icon={<Package className="size-4" />}
                  title="Default paket"
                  body={s.planDefault.label}
                  active={prefs.selection === "default"}
                  disabled={locked || choose.isPending}
                  busy={pending?.type === "default"}
                  onClick={() => choose.mutate({ type: "default" })}
                />
              </div>

              <ul className="space-y-2" role="radiogroup" aria-label="Versi Gemini">
                {s.versions.map((v) => {
                  const selected = prefs.selection === "manual" && prefs.version === v.id;
                  const st = STATUS[v.status] ?? STATUS["unavailable"]!;
                  const cost = v.credits?.[mode as keyof typeof v.credits];
                  return (
                    <motion.li
                      key={v.id}
                      layout
                      transition={{ type: "spring", stiffness: 420, damping: 34 }}
                    >
                      <button
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        disabled={!v.selectable || (locked && !selected) || choose.isPending}
                        onClick={() => choose.mutate({ type: "select", versionId: v.id })}
                        className={cn(
                          "relative w-full rounded-2xl border bg-card p-3 text-left transition-colors",
                          selected
                            ? "border-primary bg-primary/5 shadow-[0_0_0_3px_color-mix(in_oklab,var(--primary)_14%,transparent)]"
                            : "hover:bg-secondary/60",
                          !v.selectable && "opacity-60",
                        )}
                      >
                        <span className="flex items-start gap-3">
                          <span
                            className={cn(
                              "mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border",
                              selected
                                ? "border-primary bg-primary text-primary-foreground"
                                : "border-border",
                            )}
                          >
                            <AnimatePresence>
                              {selected ? (
                                <motion.span
                                  initial={{ scale: 0 }}
                                  animate={{ scale: 1 }}
                                  exit={{ scale: 0 }}
                                >
                                  <Check className="size-3" />
                                </motion.span>
                              ) : null}
                            </AnimatePresence>
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex flex-wrap items-center gap-1.5">
                              <span className="text-sm font-bold">{v.label}</span>
                              {v.requestedAs ? (
                                <span className="text-xs text-muted-foreground">
                                  ({v.requestedAs})
                                </span>
                              ) : null}
                              <span
                                className={cn(
                                  "label-mono rounded-full px-1.5 py-px text-[0.625rem]",
                                  st.className,
                                )}
                              >
                                {st.text}
                              </span>
                              {pending?.type === "select" && pending.versionId === v.id ? (
                                <Loader2 className="size-3.5 animate-spin text-primary" />
                              ) : null}
                            </span>
                            <span className="mt-0.5 block font-mono text-[0.6875rem] text-muted-foreground">
                              {v.provider} · API: {v.gatewayId ?? "—"}
                              {v.directId ? ` · Google: ${v.directId}` : ""}
                            </span>
                            <span className="mt-1 block text-xs text-muted-foreground">
                              {v.selectable ? v.note : v.reason}
                            </span>
                            {v.status === "key_only" ? (
                              <span className="mt-1 flex items-start gap-1 text-xs text-violet">
                                <KeyRound className="mt-0.5 size-3 shrink-0" /> {v.reason}
                              </span>
                            ) : null}
                            <span className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[0.6875rem]">
                              <span className="inline-flex items-center gap-1">
                                <Coins className="size-3" />
                                {v.credits ? (
                                  <>
                                    {cost ?? v.credits.standard} kredit / build{" "}
                                    <span className="text-muted-foreground">
                                      ({v.credits.fast}/{v.credits.standard}/{v.credits.thinking}{" "}
                                      Fast/Standard/Thinking)
                                    </span>
                                  </>
                                ) : (
                                  <span className="text-muted-foreground">Tanpa harga</span>
                                )}
                              </span>
                              <span
                                className="text-muted-foreground"
                                title={v.freeTierSource ?? undefined}
                              >
                                {v.googleFreeTier === true
                                  ? "Tier gratis Google: ada (kunci sendiri)"
                                  : v.googleFreeTier === false
                                    ? "Tier gratis Google: tidak ada"
                                    : "Tier gratis Google: belum diverifikasi"}
                              </span>
                            </span>
                          </span>
                        </span>
                      </button>
                    </motion.li>
                  );
                })}
              </ul>

              <button
                type="button"
                disabled={choose.isPending || prefs.selection === "auto"}
                onClick={() => choose.mutate({ type: locked ? "unlock" : "lock" })}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border px-3 py-2.5 text-sm font-medium hover:bg-secondary disabled:opacity-50"
              >
                {locked ? <LockOpen className="size-4" /> : <Lock className="size-4" />}
                {locked
                  ? "Buka kunci model"
                  : prefs.selection === "auto"
                    ? "AI Otomatis tidak bisa dikunci"
                    : "Kunci model ini"}
              </button>
              <p className="flex items-start gap-1.5 text-[0.6875rem] text-muted-foreground">
                <TriangleAlert className="mt-0.5 size-3 shrink-0" /> Kalau model sibuk atau kuotanya
                habis, Build pindah ke model cadangan dan log Build menyebut model yang benar-benar
                memproses. Model yang dikunci tidak pindah. Biaya dipotong sekali per Build, tidak
                bertambah saat pindah model.
              </p>
              <p className="text-[0.6875rem] text-muted-foreground">
                Lewat chat juga bisa: “Ganti ke Gemini 3.8 Flash”, “Gunakan AI otomatis”, “Kunci
                model ini”.
              </p>
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function OptionCard({
  icon,
  title,
  body,
  active,
  disabled,
  busy,
  onClick,
}: {
  icon: React.ReactNode;
  title: string;
  body: string;
  active: boolean;
  disabled: boolean;
  busy: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      disabled={disabled && !active}
      onClick={onClick}
      className={cn(
        "rounded-2xl border p-3 text-left transition-colors disabled:opacity-50",
        active ? "border-primary bg-navy text-navy-foreground" : "bg-card hover:bg-secondary/60",
      )}
    >
      <span className="flex items-center gap-1.5 text-sm font-bold">
        {busy ? <Loader2 className="size-4 animate-spin" /> : icon} {title}
        {active ? <Check className="ml-auto size-4 text-brand" /> : null}
      </span>
      <span
        className={cn(
          "mt-1 block text-xs",
          active ? "text-navy-foreground/70" : "text-muted-foreground",
        )}
      >
        {body}
      </span>
    </button>
  );
}
