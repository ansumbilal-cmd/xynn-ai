import { motion } from "motion/react";
import {
  Brain,
  ChevronDown,
  Clapperboard,
  CircleDot,
  Coins,
  Gem,
  Lock,
  Sparkles,
  Wand2,
  Workflow,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  CATEGORIES,
  MODELS,
  TOOLS,
  getModel,
  type CategoryId,
  type ModeId,
  type ModelId,
} from "@/lib/catalog";

const spring = { type: "spring" as const, stiffness: 420, damping: 34, mass: 0.7 };

/** Animated bounding box that glides between selected cards. */
export function SelectionBox({ layoutId, label }: { layoutId: string; label?: string }) {
  return (
    <motion.span
      layoutId={layoutId}
      transition={spring}
      className="pointer-events-none absolute -inset-px z-10 rounded-[inherit] border-[1.5px] border-primary shadow-[0_0_0_4px_color-mix(in_oklab,var(--primary)_12%,transparent)]"
    >
      {["-left-1 -top-1", "-right-1 -top-1", "-left-1 -bottom-1", "-right-1 -bottom-1"].map(
        (pos) => (
          <span
            key={pos}
            className={cn(
              "absolute size-2 rounded-[2px] border-[1.5px] border-primary bg-background",
              pos,
            )}
          />
        ),
      )}
      {label ? (
        <span className="label-mono absolute -top-2.5 left-3 rounded-sm bg-primary px-1.5 py-px text-[0.625rem] text-primary-foreground">
          {label}
        </span>
      ) : null}
    </motion.span>
  );
}

export const MODEL_ICONS: Record<ModelId, LucideIcon> = {
  astra: Sparkles,
  gemini: Gem,
  sonnet: Brain,
  opus: Workflow,
  lunexa: Clapperboard,
};
export const MODE_ICONS: Record<ModeId, LucideIcon> = {
  auto: Wand2,
  fast: Zap,
  thinking: Brain,
  agent: Workflow,
  standard: CircleDot,
};

export function ModelBadge({ id, className }: { id: ModelId; className?: string }) {
  const Icon = MODEL_ICONS[id];
  return (
    <span
      className={cn(
        "grid size-10 shrink-0 place-items-center rounded-xl text-primary-foreground",
        id === "astra" ? "bg-navy" : "bg-brand",
        className,
      )}
    >
      <Icon className="size-5" />
    </span>
  );
}

export function ModelSelector({
  value,
  onChange,
  allowed,
  geminiLabel,
  geminiCosts,
  onOpenGemini,
}: {
  value: ModelId;
  onChange: (id: ModelId) => void;
  allowed?: string[] | undefined;
  /** Active Gemini version, shown on the Google Gemini card. */
  geminiLabel?: string | undefined;
  /** Credit range of the active Gemini version, when known. */
  geminiCosts?: number[] | undefined;
  /** Opens the Gemini version selector. */
  onOpenGemini?: (() => void) | undefined;
}) {
  const group = useId();
  return (
    <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="AI Model">
      {MODELS.map((m) => {
        const selected = m.id === value;
        const gemini = m.id === "gemini" && onOpenGemini !== undefined;
        const costs = gemini && geminiCosts?.length ? geminiCosts : m.modes.map((x) => x.cost);
        const locked = allowed !== undefined && !allowed.includes(m.id);
        return (
          <motion.div
            key={m.id}
            whileHover={{ y: -2 }}
            transition={spring}
            className={cn(
              "relative rounded-2xl border bg-card p-4 shadow-float",
              selected ? "border-transparent" : "border-border",
            )}
          >
            {selected ? <SelectionBox layoutId={`model-${group}`} label="Selected" /> : null}
            <div className="flex items-start gap-3">
              <ModelBadge id={m.id} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="truncate text-base font-bold">{m.name}</h3>
                  {locked ? (
                    <span className="label-mono inline-flex items-center gap-1 text-muted-foreground">
                      <Lock className="size-3" /> Paket {m.plan}
                    </span>
                  ) : (
                    <span className="label-mono inline-flex items-center gap-1 text-success">
                      <span className="size-1.5 rounded-full bg-success" /> Connected
                    </span>
                  )}
                </div>
                {gemini ? (
                  <button
                    type="button"
                    onClick={() => {
                      onChange(m.id);
                      onOpenGemini();
                    }}
                    className="label-mono mt-0.5 inline-flex max-w-full items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-foreground hover:bg-secondary/70"
                    aria-label="Pilih versi Gemini"
                  >
                    <span className="truncate">
                      {m.vendor} · {geminiLabel ?? "…"}
                    </span>
                    <ChevronDown className="size-3 shrink-0" />
                  </button>
                ) : (
                  <p className="label-mono text-muted-foreground">
                    {m.vendor} · {m.slug}
                    {m.routeNote ? ` · ${m.routeNote}` : ""}
                  </p>
                )}
              </div>
            </div>
            <p className="mt-3 text-sm text-muted-foreground">{m.description}</p>
            <ul className="mt-3 flex flex-wrap gap-1.5">
              {m.strengths.map((s) => (
                <li
                  key={s}
                  className="rounded-full bg-secondary px-2 py-0.5 text-xs text-secondary-foreground"
                >
                  {s}
                </li>
              ))}
            </ul>
            <div className="mt-4 flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                <Coins className="size-3.5" /> {Math.min(...costs)}–{Math.max(...costs)} kredit /
                build
              </span>
              <Button
                type="button"
                size="sm"
                variant={selected ? "default" : "outline"}
                role="radio"
                aria-checked={selected}
                disabled={locked}
                onClick={() => {
                  onChange(m.id);
                  if (gemini) onOpenGemini();
                }}
              >
                {locked
                  ? "Terkunci"
                  : gemini
                    ? selected
                      ? "Ganti versi"
                      : "Pilih versi"
                    : selected
                      ? "Selected"
                      : "Select Model"}
              </Button>
            </div>
          </motion.div>
        );
      })}
    </div>
  );
}

export function ModeSelector({
  model,
  value,
  onChange,
  costOf,
}: {
  model: ModelId;
  value: ModeId;
  onChange: (id: ModeId) => void;
  /** Price per mode for the active model version (Gemini versions differ). */
  costOf?: ((modeId: ModeId, fallback: number) => number) | undefined;
}) {
  const group = useId();
  const def = getModel(model);
  if (!def) return null;
  return (
    <div
      className={cn(
        "grid gap-3",
        def.modes.length === 4 ? "sm:grid-cols-2 xl:grid-cols-4" : "sm:grid-cols-3",
      )}
      role="radiogroup"
      aria-label="Build Mode"
    >
      {def.modes.map((mode) => {
        const Icon = MODE_ICONS[mode.id];
        const selected = mode.id === value;
        return (
          <motion.button
            key={mode.id}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(mode.id)}
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.985 }}
            transition={spring}
            className={cn(
              "relative rounded-2xl border bg-card p-4 text-left shadow-float focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
              selected ? "border-transparent" : "border-border",
            )}
          >
            {selected ? <SelectionBox layoutId={`mode-${group}`} /> : null}
            <div className="flex items-center justify-between gap-2">
              <span
                className={cn(
                  "grid size-9 place-items-center rounded-lg",
                  selected ? "bg-primary text-primary-foreground" : "bg-secondary text-foreground",
                )}
              >
                <Icon className="size-4.5" />
              </span>
              <span className="label-mono inline-flex items-center gap-1 text-muted-foreground">
                <Coins className="size-3" /> {costOf ? costOf(mode.id, mode.cost) : mode.cost}
              </span>
            </div>
            <div className="mt-3 flex items-center gap-2">
              <h4 className="font-display text-base font-bold">{mode.name} Mode</h4>
              {selected ? <span className="label-mono text-primary">● Active</span> : null}
            </div>
            <p className="text-sm text-muted-foreground">{mode.tagline}</p>
            <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
              {mode.points.map((p) => (
                <li key={p} className="flex gap-1.5">
                  <span className="mt-1.5 size-1 shrink-0 rounded-full bg-violet" />
                  {p}
                </li>
              ))}
            </ul>
            <p className="mt-3 border-t border-dashed pt-2 text-[0.6875rem] leading-snug text-foreground/70">
              {mode.applied}
            </p>
          </motion.button>
        );
      })}
    </div>
  );
}

export function ToolSelector({
  value,
  onChange,
}: {
  value: string;
  onChange: (id: string) => void;
}) {
  const group = useId();
  const current = TOOLS.find((t) => t.id === value);
  const category: CategoryId = current?.category ?? "web";
  return (
    <div>
      <div className="flex gap-1 overflow-x-auto pb-2" role="tablist" aria-label="Kategori tools">
        {CATEGORIES.map((c) => {
          const active = c.id === category;
          return (
            <button
              key={c.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                const first = TOOLS.find((t) => t.category === c.id && t.kind !== "soon");
                if (first) onChange(first.id);
              }}
              className={cn(
                "relative shrink-0 rounded-full px-3 py-1.5 text-sm font-medium",
                active ? "text-primary-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {active ? (
                <motion.span
                  layoutId={`cat-${group}`}
                  transition={spring}
                  className="absolute inset-0 rounded-full bg-navy"
                />
              ) : null}
              <span className="relative">{c.name}</span>
            </button>
          );
        })}
      </div>
      <motion.div layout className="mt-1 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {TOOLS.filter((t) => t.category === category).map((t, i) => {
          const selected = t.id === value;
          const soon = t.kind === "soon";
          return (
            <motion.button
              key={t.id}
              type="button"
              disabled={soon}
              aria-pressed={selected}
              onClick={() => onChange(t.id)}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...spring, delay: i * 0.03 }}
              className={cn(
                "relative rounded-xl border bg-card px-3 py-2.5 text-left",
                selected ? "border-transparent" : "border-border",
                soon ? "cursor-not-allowed opacity-60" : "hover:bg-secondary/60",
              )}
            >
              {selected ? <SelectionBox layoutId={`tool-${group}`} /> : null}
              <span className="flex items-center justify-between gap-2">
                <span className="truncate text-sm font-semibold">{t.name}</span>
                {soon ? (
                  <span className="label-mono inline-flex shrink-0 items-center gap-1 text-muted-foreground">
                    <Lock className="size-3" /> Coming soon
                  </span>
                ) : (
                  <span className="label-mono shrink-0 text-muted-foreground">
                    {t.kind === "web" ? "Preview" : "Teks"}
                  </span>
                )}
              </span>
              <span className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">
                {t.description}
              </span>
            </motion.button>
          );
        })}
      </motion.div>
    </div>
  );
}
