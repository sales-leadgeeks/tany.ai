"use client";

import { useTransition } from "react";

import { logoutAction } from "@/app/admin/logout-action";
import { useI18n } from "@/lib/i18n/client";

import { Button } from "./ui/button";

export function LogoutButton() {
  const { t } = useI18n();
  const [isPending, startTransition] = useTransition();
  return (
    <Button variant="quiet" size="sm" onClick={() => startTransition(() => logoutAction())} disabled={isPending}>
      {t("admin.logout")}
    </Button>
  );
}
