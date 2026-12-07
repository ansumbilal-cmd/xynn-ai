import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("size-7", className)} aria-hidden="true">
      <defs>
        <linearGradient id="xynn-mark" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--primary)" />
          <stop offset="1" stopColor="var(--violet)" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="14" fill="var(--navy)" />
      <path d="M18 16l28 32M46 16L18 48" stroke="url(#xynn-mark)" strokeWidth="8" strokeLinecap="round" />
      <circle cx="32" cy="32" r="4" fill="var(--navy-foreground)" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-display text-lg font-extrabold tracking-tight", className)}>
      <LogoMark />
      XYNN AI
    </span>
  );
}
