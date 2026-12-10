import { motion } from "motion/react";
import { cn } from "@/lib/utils";

/** The active item lifts off its dock with a springy bounce, a glow and a small light dot under it. */
export function BounceItem({ active, group, className, children }: { active: boolean; group: string; className?: string; children: React.ReactNode }) {
  return (
    <motion.span
      animate={{ y: active ? -7 : 0, scale: active ? 1.06 : 1 }}
      whileTap={{ scale: 0.9 }}
      transition={{ type: "spring", stiffness: 520, damping: 13 }}
      className={cn(
        "relative inline-flex items-center justify-center gap-1.5 rounded-full font-medium",
        active ? "bg-brand text-primary-foreground shadow-[0_8px_20px_-6px_var(--primary)]" : "text-muted-foreground",
        className,
      )}
    >
      {children}
      {active ? <motion.span layoutId={`dot-${group}`} className="absolute -bottom-2.5 left-1/2 size-1 -translate-x-1/2 rounded-full bg-primary shadow-[0_0_8px_var(--primary)]" /> : null}
    </motion.span>
  );
}
