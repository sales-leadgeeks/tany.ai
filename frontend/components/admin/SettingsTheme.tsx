"use client";

import { useThemeMode } from "@/components/theme-provider";
import type { ThemeMode } from "@/lib/theme";
import { useI18n } from "@/lib/i18n/client";

const THEMES: ThemeMode[] = ["light", "dark", "system"];

export function SettingsTheme() {
  const { t } = useI18n();
  const { theme, setTheme } = useThemeMode();

  return (
    <fieldset className="max-w-[26rem]">
      <legend className="sr-only">{t("admin.settings.theme.legend")}</legend>
      {THEMES.map((option) => (
        <label key={option} className="flex min-h-11 cursor-pointer items-baseline gap-3 border-b border-rule py-3 first-of-type:pt-0">
          <input
            type="radio"
            name="admin-theme"
            value={option}
            checked={option === theme}
            onChange={() => setTheme(option)}
            className="h-4 w-4 translate-y-0.5 accent-ink"
          />
          <span>
            <span className="block font-semibold">{t(`admin.settings.theme.${option}.label`)}</span>
            <span className="block text-small text-ink-2">{t(`admin.settings.theme.${option}.description`)}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
