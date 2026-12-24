"use client";

import { useThemeMode } from "@/components/theme-provider";
import type { ThemeMode } from "@/lib/theme";
import { useI18n } from "@/lib/i18n/client";

const THEMES: ThemeMode[] = ["light", "dark", "system"];

export function SettingsTheme() {
  const { t } = useI18n();
  const { theme, setTheme } = useThemeMode();

  return (
    <fieldset className="grid gap-3 sm:grid-cols-3">
      <legend className="sr-only">{t("admin.settings.theme.legend")}</legend>
      {THEMES.map((option) => {
        return (
          <label
            key={option}
            className="relative flex min-h-[44px] cursor-pointer items-start gap-3 rounded-xl border border-border bg-background/50 p-4 text-left transition-colors hover:bg-muted/60 has-[:checked]:border-primary has-[:checked]:ring-2 has-[:checked]:ring-primary/40 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
          >
            <input
              type="radio"
              name="admin-theme"
              value={option}
              checked={option === theme}
              onChange={() => setTheme(option)}
              className="peer sr-only"
            />
            <span
              aria-hidden="true"
              className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border border-muted-foreground peer-checked:border-primary peer-checked:[&>span]:opacity-100"
            >
              <span className="size-2 rounded-full bg-primary opacity-0" />
            </span>
            <span className="flex flex-col gap-1">
              <span className="text-sm font-semibold text-foreground">{t(`admin.settings.theme.${option}.label`)}</span>
              <span className="text-xs text-muted-foreground">{t(`admin.settings.theme.${option}.description`)}</span>
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}
