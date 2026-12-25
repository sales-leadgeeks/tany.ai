"use client";

import { useEffect, useEffectEvent, useRef } from "react";

import { useI18n } from "@/lib/i18n/client";

import { useConfirm } from "./ui/confirm";

/**
 * Asks before unsaved changes are lost, both when leaving the site and when following a
 * link inside it. The App Router has no navigation event to cancel, so links are
 * intercepted before Next.js handles the click. Render the returned dialog.
 */
export function useUnsavedChanges(dirty: boolean) {
  const { t } = useI18n();
  const { confirm, dialog } = useConfirm();
  const allowed = useRef(false);

  /** Resolves to true when the changes may be lost. */
  const confirmLeave = () =>
    confirm({
      title: t("admin.save.leaveTitle"),
      description: t("admin.save.dirty"),
      action: t("admin.save.leave"),
      cancel: t("admin.save.stay"),
    });
  const follow = useEffectEvent(async (link: HTMLAnchorElement) => {
    if (!(await confirmLeave())) return;
    // The same click again, so that the link does whatever it does.
    allowed.current = true;
    link.click();
    allowed.current = false;
  });

  useEffect(() => {
    if (!dirty) return;

    const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }
      const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link || link.target === "_blank" || link.origin !== window.location.origin) return;
      if (link.pathname === window.location.pathname && link.search === window.location.search) return;
      if (allowed.current) return;
      event.preventDefault();
      event.stopPropagation();
      void follow(link);
    };

    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty]);

  return { confirmLeave, dialog };
}
