"use client";

import { Moon, Sun } from "lucide-react";

import { useI18n } from "@/lib/i18n/client";

import { Button } from "./admin/ui/button";
import { useThemeMode } from "./theme-provider";

export function ThemeToggle() {
  const { t } = useI18n();
  const { resolvedTheme, setTheme } = useThemeMode();
  const isDark = resolvedTheme === "dark";
  const Icon = isDark ? Moon : Sun;
  const label = t(!resolvedTheme ? "common.theme.toggle" : isDark ? "common.theme.toLight" : "common.theme.toDark");
  return (
    <Button variant="quiet" size="sm" aria-label={label} onClick={() => setTheme(isDark ? "light" : "dark")}>
      <Icon aria-hidden="true" className="h-4 w-4" />
    </Button>
  );
}
