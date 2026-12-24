"use client";

import { useTransition } from "react";
import { LogOut } from "lucide-react";

import { Button } from "./ui/button";
import { logoutAction } from "@/app/admin/logout-action";
import { useI18n } from "@/lib/i18n/client";

export function LogoutButton() {
  const { t } = useI18n();
  const [isPending, startTransition] = useTransition();

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={() => startTransition(() => logoutAction())}
      disabled={isPending}
      aria-label={t("admin.logout")}
      className="text-muted-foreground hover:text-destructive"
    >
      <LogOut aria-hidden="true" className="h-4 w-4" />
    </Button>
  );
}
