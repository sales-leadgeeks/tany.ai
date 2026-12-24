"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";

import { findNavItem, type AdminNavItem } from "@/lib/admin-nav";
import { useI18n } from "@/lib/i18n/client";

import { ThemeToggle } from "../ThemeToggle";
import { LogoutButton } from "./LogoutButton";
import { Button } from "./ui/button";
import { AdminNav } from "./AdminSidebar";

type AdminHeaderProps = {
  email: string;
  pages: AdminNavItem["id"][];
};

export function AdminHeader({ email, pages }: AdminHeaderProps) {
  const { t } = useI18n();
  const { id } = findNavItem(usePathname());
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const closeMobileMenu = useCallback(() => setShowMobileMenu(false), []);

  return (
    <header className="flex items-center justify-between gap-3 border-b border-border bg-card px-4 py-4 sm:px-6 lg:px-8">
      <div className="flex min-w-0 items-center gap-3">
        <Button
          ref={menuButtonRef}
          type="button"
          variant="ghost"
          size="sm"
          className="shrink-0 lg:hidden"
          aria-label={t("admin.menu.open")}
          onClick={() => setShowMobileMenu(true)}
        >
          <Menu aria-hidden="true" className="h-5 w-5" />
        </Button>
        <div>
          <h1 className="text-lg font-semibold text-foreground">{t(`admin.nav.${id}.label`)}</h1>
          <p className="text-sm text-muted-foreground">{t(`admin.nav.${id}.description`)}</p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <ThemeToggle />
        <LogoutButton />
      </div>

      {showMobileMenu ? (
        <MobileDrawer
          email={email}
          pages={pages}
          triggerRef={menuButtonRef}
          onClose={closeMobileMenu}
        />
      ) : null}
    </header>
  );
}

const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

type MobileDrawerProps = {
  email: string;
  pages: AdminNavItem["id"][];
  triggerRef: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
};

function MobileDrawer({ email, pages, triggerRef, onClose }: MobileDrawerProps) {
  const { t } = useI18n();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const trigger = triggerRef.current;
    closeRef.current?.focus();

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    document.addEventListener("keydown", onKeyDown);

    const mql = window.matchMedia("(min-width: 1024px)");
    const onChange = (event: MediaQueryListEvent) => {
      if (event.matches) {
        onClose();
      }
    };
    mql.addEventListener("change", onChange);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      mql.removeEventListener("change", onChange);
      document.body.style.overflow = previousOverflow;
      trigger?.focus();
    };
  }, [onClose, triggerRef]);

  const handleTrap = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Tab") return;
    const nodes = panelRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE);
    if (!nodes || nodes.length === 0) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    const activeEl = document.activeElement;
    if (event.shiftKey && activeEl === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && activeEl === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return createPortal(
    <>
      <div className="fixed inset-0 z-50 bg-black/50 lg:hidden" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={t("admin.menu.drawer")}
        onKeyDown={handleTrap}
        className="fixed inset-y-0 left-0 z-50 h-dvh w-72 max-w-[85vw] overflow-y-auto border-r border-border bg-card p-6 text-card-foreground shadow-xl lg:hidden"
      >
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.25em] text-link">tany.ai</p>
            <p className="font-semibold">{t("admin.panel")}</p>
          </div>
          <Button
            ref={closeRef}
            type="button"
            variant="ghost"
            size="sm"
            aria-label={t("admin.menu.close")}
            onClick={onClose}
          >
            <X aria-hidden="true" className="h-5 w-5" />
          </Button>
        </div>
        <p className="mt-4 text-xs text-muted-foreground">{email}</p>
        <div className="mt-6">
          <AdminNav pages={pages} onNavigate={onClose} />
        </div>
      </div>
    </>,
    document.body,
  );
}
