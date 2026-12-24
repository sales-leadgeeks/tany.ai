"use client";

import { useTransition } from "react";
import { LogOut } from "lucide-react";

import { Button } from "./ui/button";
import { logoutAction } from "@/app/admin/logout-action";

export function LogoutButton() {
  const [isPending, startTransition] = useTransition();

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={() => startTransition(() => logoutAction())}
      disabled={isPending}
      aria-label="Keluar"
      className="text-muted-foreground hover:text-destructive"
    >
      <LogOut className="h-4 w-4" />
      <span className="sr-only">Keluar</span>
    </Button>
  );
}
