import { cn } from "cn";
import { MonitorIcon, MoonIcon, SunIcon } from "lucide-react";

import { useTheme } from "@/lib/theme";
import type { ThemePalette, ThemePreference } from "@/lib/theme";

const THEME_OPTIONS: readonly {
  value: ThemePreference;
  label: string;
  icon: typeof SunIcon;
}[] = [
  { value: "light", label: "Light", icon: SunIcon },
  { value: "dark", label: "Dark", icon: MoonIcon },
  { value: "system", label: "System", icon: MonitorIcon },
];

const PALETTE_OPTIONS: readonly {
  value: ThemePalette;
  label: string;
  swatchClass: string;
}[] = [
  {
    value: "cocoa",
    label: "Cocoa",
    swatchClass: "bg-[oklch(0.46_0.065_48)] dark:bg-[oklch(0.77_0.072_55)]",
  },
  {
    value: "sage",
    label: "Sage",
    swatchClass: "bg-[oklch(0.46_0.075_155)] dark:bg-[oklch(0.76_0.08_152)]",
  },
];

export const ThemeSwitcher = ({ className }: { className?: string }) => {
  const { preference, setPreference, palette, setPalette } = useTheme();

  return (
    <div className={cn("space-y-1.5", className)}>
      <fieldset
        aria-label="Theme mode"
        className="border-border bg-muted/70 grid grid-cols-3 gap-0.5 rounded-lg border p-0.5"
      >
        {THEME_OPTIONS.map((option) => {
          const Icon = option.icon;
          const isActive = preference === option.value;

          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={isActive}
              onClick={() => {
                setPreference(option.value);
              }}
              className={cn(
                "flex cursor-pointer items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs transition-colors",
                isActive
                  ? "bg-card text-foreground font-medium shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Icon className="size-3.5 shrink-0" />
              <span>{option.label}</span>
            </button>
          );
        })}
      </fieldset>

      <fieldset
        aria-label="Accent color"
        className="border-border bg-muted/70 grid grid-cols-2 gap-0.5 rounded-lg border p-0.5"
      >
        {PALETTE_OPTIONS.map((option) => {
          const isActive = palette === option.value;

          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={isActive}
              onClick={() => {
                setPalette(option.value);
              }}
              className={cn(
                "flex cursor-pointer items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs transition-colors",
                isActive
                  ? "bg-card text-foreground font-medium shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "size-2.5 shrink-0 rounded-full",
                  option.swatchClass
                )}
              />
              <span>{option.label}</span>
            </button>
          );
        })}
      </fieldset>
    </div>
  );
};
