"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";

import { Wordmark } from "@/components/Wordmark";
import { findNavItem, type AdminNavItem } from "@/lib/admin-nav";
import { useI18n } from "@/lib/i18n/client";

import { ThemeToggle } from "../ThemeToggle";
import { AdminNav } from "./AdminNav";
import { Account } from "./AdminSidebar";
import { LogoutButton } from "./LogoutButton";
import { Button } from "./ui/button";

type AdminHeaderProps = { email: string; pages: AdminNavItem["id"][] };

export function AdminHeader({ email, pages }: AdminHeaderProps) {
  const { t } = useI18n();
  const page = findNavItem(usePathname());
  const drawerRef = useRef<HTMLDialogElement>(null);
  const close = () => drawerRef.current?.close();

  // From lg on the menu stands beside the page.
  useEffect(() => {
    const wide = window.matchMedia("(min-width: 1024px)");
    const onChange = (event: MediaQueryListEvent) => event.matches && drawerRef.current?.close();
    wide.addEventListener("change", onChange);
    return () => wide.removeEventListener("change", onChange);
  }, []);

  return (
    <header className="px-5 pt-3 sm:px-8 lg:px-12 lg:pt-6">
      <div className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-1">
          <Button
            variant="quiet"
            size="sm"
            className="-ml-3 lg:hidden"
            aria-label={t("admin.menu.open")}
            onClick={() => drawerRef.current?.showModal()}
          >
            <Menu aria-hidden="true" className="h-5 w-5" />
          </Button>
          <div className="min-w-0">
            <h1 className="q-page">{page ? t(`admin.nav.${page.id}.label`) : t("common.notFound.title")}</h1>
          </div>
        </div>
        <div className="-mr-2.5 flex shrink-0 items-center">
          <ThemeToggle />
          <LogoutButton />
        </div>
      </div>
      {page ? <p className="mt-2 max-w-[40rem] text-ink-2">{t(`admin.nav.${page.id}.description`)}</p> : null}

      {/* The dialog keeps the focus inside, closes with Escape and gives the focus back. */}
      <dialog
        ref={drawerRef}
        aria-label={t("admin.menu.drawer")}
        onClick={(event) => {
          // A click on the backdrop targets the dialog itself.
          if (event.target === event.currentTarget) close();
        }}
        className="drawer m-0 h-dvh max-h-none w-72 max-w-[85vw] bg-shade text-ink lg:hidden"
      >
        <div className="flex min-h-full flex-col gap-5 p-5 pt-3">
          <div className="flex items-center justify-between">
            <Wordmark className="q-4" />
            <Button variant="quiet" size="sm" className="-mr-2" aria-label={t("admin.menu.close")} onClick={close}>
              <X aria-hidden="true" className="h-5 w-5" />
            </Button>
          </div>
          <div className="flex-1">
            <AdminNav pages={pages} place="drawer" onNavigate={close} />
          </div>
          <Account email={email} />
        </div>
      </dialog>
    </header>
  );
}
