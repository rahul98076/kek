import { cn } from "cn";
import {
  BarChart3Icon,
  CalendarIcon,
  ChefHatIcon,
  MenuIcon,
  PackageIcon,
  SettingsIcon,
  ShoppingBagIcon,
  UsersIcon,
  UtensilsCrossedIcon,
  XIcon,
} from "lucide-react";
import { useState } from "react";
import { NavLink, Outlet } from "react-router";

import { Button } from "@/components/ui/button";

const NAV_ITEMS = [
  { to: "/orders", label: "Orders", icon: ShoppingBagIcon },
  { to: "/calendar", label: "Calendar", icon: CalendarIcon },
  { to: "/prep", label: "Prep", icon: ChefHatIcon },
  { to: "/inventory", label: "Inventory", icon: PackageIcon },
  { to: "/menu", label: "Menu", icon: UtensilsCrossedIcon },
  { to: "/customers", label: "Customers", icon: UsersIcon },
  { to: "/reports", label: "Reports", icon: BarChart3Icon },
  { to: "/settings", label: "Settings", icon: SettingsIcon },
] as const;

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
    isActive
      ? "bg-primary text-primary-foreground"
      : "text-muted-foreground hover:bg-muted hover:text-foreground"
  );

export const AppLayout = () => {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  return (
    <div className="bg-background text-foreground flex min-h-screen flex-col md:flex-row">
      <header className="border-border bg-card sticky top-0 z-30 flex h-14 items-center justify-between border-b px-4 md:hidden">
        <div className="flex items-baseline gap-2">
          <span className="text-lg font-semibold tracking-tight">kek</span>
          <span className="text-muted-foreground text-xs">
            Penny&apos;s Cakes
          </span>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={mobileNavOpen ? "Close navigation" : "Open navigation"}
          aria-expanded={mobileNavOpen}
          onClick={() => {
            setMobileNavOpen((open) => !open);
          }}
        >
          {mobileNavOpen ? <XIcon /> : <MenuIcon />}
        </Button>
      </header>

      {mobileNavOpen && (
        <nav
          aria-label="Mobile navigation"
          className="border-border bg-card border-b px-3 py-2 md:hidden"
        >
          <ul className="grid grid-cols-2 gap-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;

              return (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    className={navLinkClass}
                    onClick={() => {
                      setMobileNavOpen(false);
                    }}
                  >
                    <Icon className="size-4 shrink-0" />
                    <span>{item.label}</span>
                  </NavLink>
                </li>
              );
            })}
          </ul>
        </nav>
      )}

      <aside className="border-border bg-sidebar hidden w-56 shrink-0 border-r md:flex md:flex-col">
        <div className="border-border flex h-14 flex-col justify-center border-b px-4">
          <span className="text-base font-semibold tracking-tight">kek</span>
          <span className="text-muted-foreground text-xs">
            Penny&apos;s Cakes
          </span>
        </div>
        <nav aria-label="Main navigation" className="flex-1 p-3">
          <ul className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;

              return (
                <li key={item.to}>
                  <NavLink to={item.to} className={navLinkClass}>
                    <Icon className="size-4 shrink-0" />
                    <span>{item.label}</span>
                  </NavLink>
                </li>
              );
            })}
          </ul>
        </nav>
      </aside>

      <main className="min-w-0 flex-1 px-4 py-5 sm:px-6 md:py-6">
        <div className="mx-auto max-w-5xl">
          <Outlet />
        </div>
      </main>
    </div>
  );
};
