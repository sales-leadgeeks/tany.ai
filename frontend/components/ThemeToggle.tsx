"use client";

import { Moon, Sun } from "lucide-react";

import { Button } from "./ui/button";
import { useAdminTheme } from "./AdminThemeProvider";

export function ThemeToggle() {
  const { resolvedTheme, toggleTheme, mounted } = useAdminTheme();
  const isDark = mounted && resolvedTheme === "dark";
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      aria-label={!mounted ? "Ganti tema" : isDark ? "Aktifkan mode terang" : "Aktifkan mode gelap"}
      onClick={toggleTheme}
    >
      {mounted ? (
        isDark ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />
      ) : (
        <Sun className="h-4 w-4" />
      )}
      <span className="sr-only">Toggle theme</span>
    </Button>
  );
}
