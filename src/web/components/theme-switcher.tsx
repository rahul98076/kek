import { cn } from "cn";
import { MonitorIcon, MoonIcon, SunIcon } from "lucide-react";

import { useTheme } from "@/lib/theme";
import type { ThemePreference } from "@/lib/theme";

const THEME_OPTIONS: readonly {
  value: ThemePreference;
  label: string;
  icon: typeof SunIcon;
}[] = [
  { value: "light", label: "Light", icon: SunIcon },
  { value: "dark", label: "Dark", icon: MoonIcon },
  { value: "system", label: "System", icon: MonitorIcon },
];

export const ThemeSwitcher = ({ className }: { className?: string }) => {
  const { preference, setPreference } = useTheme();

  return (
    <fieldset
      aria-label="Theme mode"
      className={cn(
        "border-border bg-muted/70 grid grid-cols-3 gap-0.5 rounded-lg border p-0.5",
        className
      )}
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
  );
};
