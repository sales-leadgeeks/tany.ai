"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { clsx } from "clsx";

import { LogoMark } from "@/components/LogoMark";
import { ADMIN_NAV_ITEMS, isNavItemActive, type AdminNavItem } from "@/lib/admin-nav";
import { useI18n } from "@/lib/i18n/client";
import { homePath } from "@/lib/i18n/config";

type AdminNavProps = { pages: AdminNavItem["id"][]; onNavigate?: () => void };

/** The admin menu, shared by the sidebar and the mobile drawer. */
export function AdminNav({ pages, onNavigate }: AdminNavProps) {
  const { t } = useI18n();
  const pathname = usePathname();
  return (
    <nav aria-label={t("admin.menu.label")}>
      <ul className="space-y-1">
        {ADMIN_NAV_ITEMS.filter(({ id }) => pages.includes(id)).map(({ href, id, icon: Icon }) => {
          const active = isNavItemActive(pathname, href);
          return (
            <li key={href}>
              <Link
                href={href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={clsx(
                  "flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <Icon aria-hidden="true" className="h-4 w-4" />
                <span>{t(`admin.nav.${id}.label`)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function AdminSidebar({ email, pages }: { email: string; pages: AdminNavItem["id"][] }) {
  const { t, locale } = useI18n();
  return (
    <aside className="hidden w-64 shrink-0 flex-col border-r border-border bg-card px-4 py-6 lg:flex">
      <Link
        href="/admin"
        className="flex items-center gap-3 rounded-lg px-2 py-2 text-left text-sm font-semibold text-foreground transition-colors duration-200 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <LogoMark className="h-10 w-10" />
        <span className="flex flex-col">
          <span className="text-xs uppercase tracking-[0.25em] text-link">tany.ai</span>
          <span>{t("admin.panel")}</span>
        </span>
      </Link>
      <div className="mt-6 rounded-lg border border-border p-3 text-xs text-muted-foreground">
        <p className="font-semibold text-foreground">{t("admin.signedInAs")}</p>
        <p className="mt-1 break-all">{email}</p>
      </div>
      <div className="mt-6 flex-1">
        <AdminNav pages={pages} />
      </div>
      <Link
        href={homePath(locale)}
        className="mt-6 rounded-lg px-3 py-2 text-sm font-medium text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {t("admin.publicSite")}
      </Link>
    </aside>
  );
}
