import { useEffect, useState } from "react";

export type ThemePreference = "light" | "dark" | "system";

export const THEME_STORAGE_KEY = "kek-theme";
export const LIGHT_THEME_COLOR = "#f5f9f6";
export const DARK_THEME_COLOR = "#212924";

const DARK_MEDIA_QUERY = "(prefers-color-scheme: dark)";

const listeners = new Set<() => void>();

const parseThemePreference = (value: string | null): ThemePreference => {
  if (value === "light" || value === "dark" || value === "system") {
    return value;
  }

  return "system";
};

const readStoredThemePreference = (): ThemePreference => {
  try {
    return parseThemePreference(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return "system";
  }
};

let currentPreference: ThemePreference = readStoredThemePreference();

export const getThemePreference = (): ThemePreference => currentPreference;

export const resolveIsDark = (preference: ThemePreference): boolean => {
  if (preference === "dark") {
    return true;
  }

  if (preference === "light") {
    return false;
  }

  return window.matchMedia(DARK_MEDIA_QUERY).matches;
};

export const applyThemePreference = (preference: ThemePreference): void => {
  const isDark = resolveIsDark(preference);
  const root = document.documentElement;

  root.classList.toggle("dark", isDark);
  root.style.colorScheme = isDark ? "dark" : "light";

  const themeColorMeta = document.querySelector('meta[name="theme-color"]');

  if (themeColorMeta !== null) {
    themeColorMeta.setAttribute(
      "content",
      isDark ? DARK_THEME_COLOR : LIGHT_THEME_COLOR
    );
  }
};

const notifyListeners = (): void => {
  for (const listener of listeners) {
    listener();
  }
};

const syncFromStorage = (): void => {
  try {
    currentPreference = parseThemePreference(
      window.localStorage.getItem(THEME_STORAGE_KEY)
    );
  } catch {
    // Retain the in-memory preference when storage reads are blocked.
  }

  applyThemePreference(currentPreference);
  notifyListeners();
};

export const setThemePreference = (preference: ThemePreference): void => {
  currentPreference = preference;

  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    // Keep the selected preference in memory when storage writes are blocked.
  }

  applyThemePreference(currentPreference);
  notifyListeners();
};

const handleMediaChange = (): void => {
  if (currentPreference === "system") {
    applyThemePreference("system");
  }
};

const handleStorage = (event: StorageEvent): void => {
  if (event.key === null || event.key === THEME_STORAGE_KEY) {
    syncFromStorage();
  }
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

  useEffect(() => {
    const syncFromStore = (): void => {
      setPreference(getThemePreference());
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
  };
};
