"use client";

import { Moon, Sun } from "lucide-react";

import { Button } from "./admin/ui/button";
import { useThemeMode } from "./theme-provider";

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useThemeMode();
  const isDark = resolvedTheme === "dark";
  const Icon = isDark ? Moon : Sun;
  const label = !resolvedTheme ? "Ganti tema" : isDark ? "Aktifkan mode terang" : "Aktifkan mode gelap";
  return (
    <Button variant="ghost" size="sm" aria-label={label} onClick={() => setTheme(isDark ? "light" : "dark")}>
      <Icon aria-hidden="true" className="h-4 w-4" />
    </Button>
  );
}
