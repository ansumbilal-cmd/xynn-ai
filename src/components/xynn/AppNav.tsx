import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  Clapperboard,
  Coins,
  FolderKanban,
  LogOut,
  Plug,
  Sparkles,
  UserRound,
  Wrench,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { BounceItem } from "./Bounce";
import { Logo } from "./Logo";
import { MainMenu } from "./MainMenu";
import { useCredits, useMe } from "./data";

const LINKS = [
  { to: "/studio", label: "Studio", short: "Buat", icon: Sparkles },
  { to: "/tools", label: "Tools", short: "Tools", icon: Wrench },
  { to: "/plugins", label: "Plugin Hub", short: "Plugin", icon: Plug },
  { to: "/story", label: "3D Story Studio", short: "3D", icon: Clapperboard },
  { to: "/characters", label: "My Characters", short: "Tokoh", icon: UserRound },
  { to: "/dashboard", label: "Dashboard", short: "Proyek", icon: FolderKanban },
  { to: "/credits", label: "Kredit", short: "Kredit", icon: Coins },
] as const;

export function AppNav() {
  const me = useMe();
  const credits = useCredits();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const path = useLocation({ select: (l) => l.pathname });

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    void navigate({ to: "/auth", replace: true });
  }

  return (
    <>
      <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-[1600px] items-center gap-3 px-4">
          <Link to="/" aria-label="XYNN AI">
            <Logo />
          </Link>
          <nav
            className="ml-2 hidden min-w-0 flex-1 items-center gap-1 overflow-x-auto sm:flex"
            aria-label="Navigasi studio"
          >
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
          <span className="flex-1 sm:hidden" />
          <Link
            to="/credits"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border bg-card px-3 py-1.5 font-mono text-xs tabular-nums"
            aria-label="Saldo kredit"
          >
            <Coins className="size-3.5 text-primary" />
            {credits.data ? credits.data.balance.toLocaleString("id-ID") : "…"}
          </Link>
          <span className="hidden max-w-40 truncate text-xs text-muted-foreground lg:block">
            {me.data?.email}
          </span>
          <Button variant="ghost" size="icon" onClick={signOut} aria-label="Keluar">
            <LogOut />
          </Button>
          <MainMenu />
        </div>
      </header>

      {/* Navigasi dock bawah HP keluar dari header */}
      <nav
        data-dock
        aria-label="Navigasi utama"
        className="fixed inset-x-3 bottom-3 z-40 grid grid-cols-7 rounded-full border bg-card/95 px-1 pb-3 pt-2 shadow-float backdrop-blur-md sm:hidden"
      >
        {LINKS.map((l) => {
          const active = path === l.to || path.startsWith(`${l.to}/`);
          return (
            <Link
              key={l.to}
              to={l.to}
              aria-current={active ? "page" : undefined}
              className="grid place-items-center"
            >
              <BounceItem active={active} group="dock" className="h-10 gap-1 px-2.5 text-xs">
                <l.icon className="size-4" />
                <span className="sr-only">{l.short}</span>
              </BounceItem>
            </Link>
          );
        })}
      </nav>
    </>
  );
}
