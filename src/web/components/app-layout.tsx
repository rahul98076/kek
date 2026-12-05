import { cn } from "cn";
import {
  BarChart3Icon,
  BookOpenIcon,
  CalendarIcon,
  ChefHatIcon,
  Loader2Icon,
  MenuIcon,
  PackageIcon,
  SettingsIcon,
  ShoppingBagIcon,
  UsersIcon,
  UtensilsCrossedIcon,
  XIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import { NavLink, Outlet } from "react-router";

import { ThemeSwitcher } from "@/components/theme-switcher";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import {
  observeDbGeneration,
  setMaintenanceMode,
  useMaintenanceMode,
} from "@/lib/maintenance";

const NAV_ITEMS = [
  { to: "/orders", label: "Orders", icon: ShoppingBagIcon },
  { to: "/calendar", label: "Calendar", icon: CalendarIcon },
  { to: "/prep", label: "Prep", icon: ChefHatIcon },
  { to: "/inventory", label: "Inventory", icon: PackageIcon },
  { to: "/menu", label: "Menu", icon: UtensilsCrossedIcon },
  { to: "/customers", label: "Customers", icon: UsersIcon },
  { to: "/reports", label: "Reports", icon: BarChart3Icon },
  { to: "/settings", label: "Settings", icon: SettingsIcon },
  { to: "/help", label: "Help", icon: BookOpenIcon },
] as const;

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
    isActive
      ? "bg-primary/12 text-primary dark:bg-primary/18 font-semibold"
      : "text-muted-foreground hover:bg-muted hover:text-foreground"
  );

export const AppLayout = () => {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const isRestoring = useMaintenanceMode();

  useEffect(() => {
    let cancelled = false;

    const pollStatus = async (): Promise<void> => {
      try {
        const response = await api.api.backups.status.$get();

        if (!response.ok || cancelled) {
          return;
        }

        const data = await response.json();

        if (cancelled) {
          return;
        }

        setMaintenanceMode(data.state === "restoring");
        observeDbGeneration(data.generation);
      } catch {
        // Retry on next interval tick while server is restarting or restoring.
      }
    };

    const intervalMs = isRestoring ? 1000 : 30_000;

    const intervalId = setInterval(() => {
      if (isRestoring || document.visibilityState === "visible") {
        void pollStatus();
      }
    }, intervalMs);

    const handleVisibilityOrFocus = (): void => {
      if (document.visibilityState === "visible") {
        void pollStatus();
      }
    };

    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);

    return () => {
      cancelled = true;
      clearInterval(intervalId);
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
    };
  }, [isRestoring]);

  return (
    <div className="bg-background text-foreground flex min-h-screen flex-col md:flex-row">
      <header className="border-border bg-card/85 sticky top-0 z-30 border-b pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] backdrop-blur-md md:hidden print:hidden">
        <div className="flex h-14 items-center justify-between px-4">
          <NavLink
            to="/orders"
            className="flex items-center gap-2"
            onClick={() => {
              setMobileNavOpen(false);
            }}
          >
            <img
              src="/favicon.svg"
              alt=""
              width={26}
              height={26}
              className="size-6.5 shrink-0"
            />
            <div className="flex items-baseline gap-2">
              <span className="text-lg font-semibold tracking-tight">kek</span>
              <span className="text-muted-foreground text-xs">
                Penny&apos;s Cakes
              </span>
            </div>
          </NavLink>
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
        </div>
      </header>

      {mobileNavOpen && (
        <nav
          aria-label="Mobile navigation"
          className="border-border bg-card border-b py-2 pr-[calc(0.75rem+env(safe-area-inset-right))] pl-[calc(0.75rem+env(safe-area-inset-left))] md:hidden print:hidden"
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
          <div className="border-border mt-2 border-t pt-2">
            <ThemeSwitcher />
          </div>
        </nav>
      )}

      <aside className="border-border bg-sidebar hidden w-56 shrink-0 border-r pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] md:sticky md:top-0 md:flex md:h-dvh md:flex-col print:hidden">
        <NavLink
          to="/orders"
          className="border-border flex h-14 shrink-0 items-center gap-2.5 border-b px-4"
        >
          <img
            src="/favicon.svg"
            alt=""
            width={28}
            height={28}
            className="size-7 shrink-0"
          />
          <div className="flex flex-col justify-center">
            <span className="text-base leading-tight font-semibold tracking-tight">
              kek
            </span>
            <span className="text-muted-foreground text-xs leading-tight">
              Penny&apos;s Cakes
            </span>
          </div>
        </NavLink>
        <nav
          aria-label="Main navigation"
          className="flex-1 overflow-y-auto p-3"
        >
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
        <div className="border-border border-t p-3">
          <ThemeSwitcher />
        </div>
      </aside>

      <main className="min-w-0 flex-1 pt-5 pr-[calc(1rem+env(safe-area-inset-right))] pb-[calc(1.25rem+env(safe-area-inset-bottom))] pl-[calc(1rem+env(safe-area-inset-left))] sm:pr-[calc(1.5rem+env(safe-area-inset-right))] sm:pl-[calc(1.5rem+env(safe-area-inset-left))] md:pt-6 md:pb-[calc(1.5rem+env(safe-area-inset-bottom))] print:p-0">
        <div className="mx-auto max-w-5xl print:max-w-none">
          {isRestoring && (
            <output
              aria-live="polite"
              className="mb-4 flex items-center gap-2.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-4 py-3 text-sm font-medium text-amber-950 dark:text-amber-100 print:hidden"
            >
              <Loader2Icon className="size-4 shrink-0 animate-spin" />
              <span>
                Restoring backup… The page will reload automatically when done.
              </span>
            </output>
          )}
          <Outlet />
        </div>
      </main>
    </div>
  );
};
