import { cn } from "cn";
import {
  BarChart3Icon,
  BookOpenIcon,
  CalendarIcon,
  ChefHatIcon,
  EllipsisIcon,
  Loader2Icon,
  PackageIcon,
  PlusIcon,
  SettingsIcon,
  ShoppingBagIcon,
  UsersIcon,
  UtensilsCrossedIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router";

import { ThemeSwitcher } from "@/components/theme-switcher";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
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

const MORE_NAV_ITEMS = [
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

const bottomTabClass = (isActive: boolean) =>
  cn(
    "flex flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium transition-colors",
    isActive
      ? "text-primary font-semibold"
      : "text-muted-foreground hover:text-foreground"
  );

export const AppLayout = () => {
  const [moreOpen, setMoreOpen] = useState(false);
  const location = useLocation();
  const isRestoring = useMaintenanceMode();

  const isOrdersActive =
    location.pathname === "/orders" ||
    (location.pathname.startsWith("/orders/") &&
      location.pathname !== "/orders/new");

  const isPrepActive = location.pathname.startsWith("/prep");
  const isCalendarActive = location.pathname.startsWith("/calendar");
  const isNewOrderActive = location.pathname === "/orders/new";

  const isMoreActive =
    moreOpen ||
    MORE_NAV_ITEMS.some((item) => location.pathname.startsWith(item.to));

  useEffect(() => {
    const mediaQuery = window.matchMedia("(min-width: 768px)");

    const handleChange = (event: MediaQueryListEvent): void => {
      if (event.matches) {
        setMoreOpen(false);
      }
    };

    if (moreOpen) {
      mediaQuery.addEventListener("change", handleChange);
    }

    return () => {
      mediaQuery.removeEventListener("change", handleChange);
    };
  }, [moreOpen]);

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
        <div className="flex h-12 items-center px-4">
          <NavLink
            to="/orders"
            className="flex items-center gap-2"
            onClick={() => {
              setMoreOpen(false);
            }}
          >
            <img
              src="/favicon.svg"
              alt=""
              width={24}
              height={24}
              className="size-6 shrink-0"
            />
            <div className="flex items-baseline gap-2">
              <span className="text-base font-semibold tracking-tight">
                kek
              </span>
              <span className="text-muted-foreground text-xs">
                Penny&apos;s Cakes
              </span>
            </div>
          </NavLink>
        </div>
      </header>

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

      <main className="min-w-0 flex-1 pt-4 pr-[calc(1rem+env(safe-area-inset-right))] pb-[calc(5.25rem+env(safe-area-inset-bottom))] pl-[calc(1rem+env(safe-area-inset-left))] sm:pr-[calc(1.5rem+env(safe-area-inset-right))] sm:pl-[calc(1.5rem+env(safe-area-inset-left))] md:pt-6 md:pb-[calc(1.5rem+env(safe-area-inset-bottom))] print:p-0">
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

      <Dialog open={moreOpen} onOpenChange={setMoreOpen}>
        <nav
          aria-label="Mobile navigation"
          className="border-border bg-card/95 fixed right-0 bottom-0 left-0 z-40 border-t pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] backdrop-blur-md md:hidden print:hidden"
        >
          <div className="flex h-16 items-stretch">
            <Link
              to="/orders"
              className={bottomTabClass(isOrdersActive)}
              aria-current={isOrdersActive ? "page" : undefined}
              onClick={() => {
                setMoreOpen(false);
              }}
            >
              <ShoppingBagIcon className="size-5" />
              <span>Orders</span>
            </Link>

            <Link
              to="/prep"
              className={bottomTabClass(isPrepActive)}
              aria-current={isPrepActive ? "page" : undefined}
              onClick={() => {
                setMoreOpen(false);
              }}
            >
              <ChefHatIcon className="size-5" />
              <span>Prep</span>
            </Link>

            <Link
              to="/calendar"
              className={bottomTabClass(isCalendarActive)}
              aria-current={isCalendarActive ? "page" : undefined}
              onClick={() => {
                setMoreOpen(false);
              }}
            >
              <CalendarIcon className="size-5" />
              <span>Calendar</span>
            </Link>

            <Link
              to="/orders/new"
              className="flex flex-1 flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] font-medium"
              aria-current={isNewOrderActive ? "page" : undefined}
              onClick={() => {
                setMoreOpen(false);
              }}
            >
              <span
                className={cn(
                  "flex size-8 items-center justify-center rounded-full shadow-xs transition-colors",
                  isNewOrderActive
                    ? "bg-primary text-primary-foreground ring-primary/30 ring-2"
                    : "bg-primary text-primary-foreground hover:bg-primary/90"
                )}
              >
                <PlusIcon className="size-4.5" />
              </span>
              <span className="text-primary font-semibold">New</span>
            </Link>

            <DialogTrigger asChild>
              <button
                type="button"
                aria-label="More navigation options"
                className={cn(bottomTabClass(isMoreActive), "cursor-pointer")}
              >
                <EllipsisIcon className="size-5" />
                <span>More</span>
              </button>
            </DialogTrigger>
          </div>
        </nav>

        <DialogContent className="top-auto bottom-[calc(4rem+env(safe-area-inset-bottom))] left-1/2 max-h-[calc(100dvh-5.5rem-env(safe-area-inset-bottom))] w-full max-w-none translate-x-[-50%] translate-y-0 overflow-y-auto rounded-t-2xl rounded-b-none border-x-0 border-b-0 p-4 shadow-lg md:hidden print:hidden">
          <DialogHeader className="text-left">
            <DialogTitle className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
              More
            </DialogTitle>
            <DialogDescription className="sr-only">
              Additional navigation links and theme settings.
            </DialogDescription>
          </DialogHeader>
          <nav aria-label="More navigation">
            <ul className="grid grid-cols-2 gap-1.5">
              {MORE_NAV_ITEMS.map((item) => {
                const Icon = item.icon;

                return (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      className={navLinkClass}
                      onClick={() => {
                        setMoreOpen(false);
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
          <div className="border-border border-t pt-3">
            <ThemeSwitcher />
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};
