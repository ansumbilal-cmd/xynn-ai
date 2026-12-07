import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Coins, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { Logo } from "./Logo";
import { useCredits, useMe } from "./data";

const LINKS = [
  { to: "/studio", label: "Studio" },
  { to: "/tools", label: "Tools" },
  { to: "/dashboard", label: "Dashboard" },
  { to: "/credits", label: "Kredit" },
] as const;

export function AppNav() {
  const me = useMe();
  const credits = useCredits();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    void navigate({ to: "/auth", replace: true });
  }

  return (
    <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-[1600px] items-center gap-3 px-4">
        <Link to="/" aria-label="XYNN AI"><Logo /></Link>
        <nav className="ml-2 flex min-w-0 flex-1 items-center gap-1 overflow-x-auto" aria-label="Navigasi studio">
          {LINKS.map((l) => (
            <Link
              key={l.to}
              to={l.to}
              className="shrink-0 rounded-full px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
              activeProps={{ className: "bg-secondary text-foreground" }}
            >
              {l.label}
            </Link>
          ))}
        </nav>
        <Link to="/credits" className="inline-flex shrink-0 items-center gap-1.5 rounded-full border bg-card px-3 py-1.5 font-mono text-xs tabular-nums" aria-label="Saldo kredit">
          <Coins className="size-3.5 text-primary" />
          {credits.data ? credits.data.balance.toLocaleString("id-ID") : "…"}
        </Link>
        <span className="hidden max-w-40 truncate text-xs text-muted-foreground lg:block">{me.data?.email}</span>
        <Button variant="ghost" size="icon" onClick={signOut} aria-label="Keluar"><LogOut /></Button>
      </div>
    </header>
  );
}
