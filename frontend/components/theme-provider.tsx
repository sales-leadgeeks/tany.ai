"use client";

import { useSyncExternalStore } from "react";
import { ThemeProvider as NextThemesProvider, useTheme, type ThemeProviderProps } from "next-themes";

import { THEME_COOKIE, type ThemeMode } from "@/lib/theme";

export function ThemeProvider({ children, defaultTheme = "system", ...props }: ThemeProviderProps) {
  return (
    <NextThemesProvider
      attribute="class"
      enableSystem
      disableTransitionOnChange
      defaultTheme={defaultTheme}
      storageKey="tany-admin-theme"
      {...props}
    >
      {children}
    </NextThemesProvider>
  );
}

const noSubscription = () => () => {};

/**
 * The chosen theme and a setter that also remembers it for the server. Both
 * values are undefined until the page has hydrated, because the server cannot
 * know them and must render the same markup as the browser.
 */
export function useThemeMode() {
  const mounted = useSyncExternalStore(noSubscription, () => true, () => false);
  const { theme, resolvedTheme, setTheme } = useTheme();

  const choose = (next: ThemeMode) => {
    setTheme(next);
    const secure = window.location.protocol === "https:" ? "; secure" : "";
    document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax${secure}`;
  };

  return {
    theme: mounted ? (theme as ThemeMode | undefined) : undefined,
    resolvedTheme: mounted ? (resolvedTheme as "light" | "dark" | undefined) : undefined,
    setTheme: choose,
  };
}
