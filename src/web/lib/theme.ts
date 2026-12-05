import { useEffect, useState } from "react";

export type ThemePreference = "light" | "dark" | "system";

export type ThemePalette = "cocoa" | "sage";

export const THEME_STORAGE_KEY = "kek-theme";
export const PALETTE_STORAGE_KEY = "kek-palette";

const THEME_COLORS: Record<ThemePalette, { light: string; dark: string }> = {
  cocoa: { light: "#faf7f2", dark: "#2b2420" },
  sage: { light: "#f5f9f6", dark: "#212924" },
};

const DARK_MEDIA_QUERY = "(prefers-color-scheme: dark)";

const listeners = new Set<() => void>();

const parseThemePreference = (value: string | null): ThemePreference => {
  if (value === "light" || value === "dark" || value === "system") {
    return value;
  }

  return "system";
};

const parseThemePalette = (value: string | null): ThemePalette => {
  if (value === "cocoa" || value === "sage") {
    return value;
  }

  return "cocoa";
};

const readStoredThemePreference = (): ThemePreference => {
  try {
    return parseThemePreference(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return "system";
  }
};

const readStoredThemePalette = (): ThemePalette => {
  try {
    return parseThemePalette(window.localStorage.getItem(PALETTE_STORAGE_KEY));
  } catch {
    return "cocoa";
  }
};

let currentPreference: ThemePreference = readStoredThemePreference();
let currentPalette: ThemePalette = readStoredThemePalette();

export const getThemePreference = (): ThemePreference => currentPreference;

export const getThemePalette = (): ThemePalette => currentPalette;

export const resolveIsDark = (preference: ThemePreference): boolean => {
  if (preference === "dark") {
    return true;
  }

  if (preference === "light") {
    return false;
  }

  return window.matchMedia(DARK_MEDIA_QUERY).matches;
};

export const applyThemeState = (
  preference: ThemePreference,
  palette: ThemePalette
): void => {
  const isDark = resolveIsDark(preference);
  const root = document.documentElement;

  root.classList.toggle("dark", isDark);
  root.style.colorScheme = isDark ? "dark" : "light";

  if (palette === "sage") {
    root.dataset.palette = "sage";
  } else {
    delete root.dataset.palette;
  }

  const themeColorMeta = document.querySelector('meta[name="theme-color"]');

  if (themeColorMeta !== null) {
    const colors = THEME_COLORS[palette];
    themeColorMeta.setAttribute("content", isDark ? colors.dark : colors.light);
  }
};

const notifyListeners = (): void => {
  for (const listener of listeners) {
    listener();
  }
};

export const setThemePreference = (preference: ThemePreference): void => {
  currentPreference = preference;

  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    // Keep the selected preference in memory when storage writes are blocked.
  }

  applyThemeState(currentPreference, currentPalette);
  notifyListeners();
};

export const setThemePalette = (palette: ThemePalette): void => {
  currentPalette = palette;

  try {
    window.localStorage.setItem(PALETTE_STORAGE_KEY, palette);
  } catch {
    // Keep the selected palette in memory when storage writes are blocked.
  }

  applyThemeState(currentPreference, currentPalette);
  notifyListeners();
};

const handleMediaChange = (): void => {
  if (currentPreference === "system") {
    applyThemeState("system", currentPalette);
  }
};

const syncFromStorage = (): void => {
  try {
    currentPreference = parseThemePreference(
      window.localStorage.getItem(THEME_STORAGE_KEY)
    );
    currentPalette = parseThemePalette(
      window.localStorage.getItem(PALETTE_STORAGE_KEY)
    );
  } catch {
    // Retain in-memory values when storage reads are blocked.
  }

  applyThemeState(currentPreference, currentPalette);
  notifyListeners();
};

const handleStorage = (event: StorageEvent): void => {
  const relevantKey =
    event.key === null ||
    event.key === THEME_STORAGE_KEY ||
    event.key === PALETTE_STORAGE_KEY;

  if (!relevantKey) {
    return;
  }

  syncFromStorage();
};

export const startThemeSync = (): (() => void) => {
  const mediaQuery = window.matchMedia(DARK_MEDIA_QUERY);

  mediaQuery.addEventListener("change", handleMediaChange);
  window.addEventListener("storage", handleStorage);
  syncFromStorage();

  return () => {
    mediaQuery.removeEventListener("change", handleMediaChange);
    window.removeEventListener("storage", handleStorage);
  };
};

export const useTheme = () => {
  const [preference, setPreference] =
    useState<ThemePreference>(getThemePreference);

  const [palette, setPalette] = useState<ThemePalette>(getThemePalette);

  useEffect(() => {
    const syncFromStore = (): void => {
      setPreference(getThemePreference());
      setPalette(getThemePalette());
    };

    listeners.add(syncFromStore);
    syncFromStore();

    return () => {
      listeners.delete(syncFromStore);
    };
  }, []);

  return {
    preference,
    setPreference: setThemePreference,
    palette,
    setPalette: setThemePalette,
  };
};
