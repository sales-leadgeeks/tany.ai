export type ThemeMode = "light" | "dark" | "system";

/** Lets the server render with the visitor's choice. */
export const THEME_COOKIE = "ta_theme";

export function isThemeMode(value: unknown): value is ThemeMode {
  return value === "light" || value === "dark" || value === "system";
}
