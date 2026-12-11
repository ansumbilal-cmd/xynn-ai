import { Link } from "@tanstack/react-router";
import { Coins, FolderKanban, Home, Menu, Sparkles, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

const ITEMS = [
  { to: "/", label: "Beranda", icon: Home },
  { to: "/studio", label: "Studio", icon: Sparkles },
  { to: "/tools", label: "Tools", icon: Wrench },
  { to: "/dashboard", label: "Proyek saya", icon: FolderKanban },
  { to: "/credits", label: "Kredit & paket", icon: Coins },
] as const;

/** Hamburger menu: every main page in one place. */
export function MainMenu() {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Buka menu"><Menu /></Button>
      </SheetTrigger>
      <SheetContent className="w-72">
        <SheetHeader>
          <SheetTitle>Menu</SheetTitle>
          <SheetDescription>Pindah ke halaman lain di XYNN AI.</SheetDescription>
        </SheetHeader>
        <nav aria-label="Menu utama" className="grid gap-1 px-3 pb-6">
          {ITEMS.map((item) => (
            <SheetClose asChild key={item.to}>
              <Link
                to={item.to}
                activeOptions={{ exact: true }}
                className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
                activeProps={{ className: "bg-secondary text-foreground" }}
              >
                <item.icon className="size-4" /> {item.label}
              </Link>
            </SheetClose>
          ))}
        </nav>
      </SheetContent>
    </Sheet>
  );
}
