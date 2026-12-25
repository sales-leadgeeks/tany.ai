"use client";

import { ViewTransition } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { clsx } from "clsx";

import { ADMIN_NAV_ITEMS, isNavItemActive, type AdminNavItem } from "@/lib/admin-nav";
import { useI18n } from "@/lib/i18n/client";
import { endPageTransition } from "@/lib/motion";

type AdminNavProps = {
  pages: AdminNavItem["id"][];
  /** The menu exists twice, beside the page and in the drawer. */
  place: "side" | "drawer";
  onNavigate?: () => void;
};

/** The items that stand together, in the order of the menu. */
function groups(items: AdminNavItem[]): AdminNavItem[][] {
  return items.reduce<AdminNavItem[][]>((result, item) => {
    const last = result.at(-1);
    if (last && last[0].group === item.group) last.push(item);
    else result.push([item]);
    return result;
  }, []);
}

export function AdminNav({ pages, place, onNavigate }: AdminNavProps) {
  const { t } = useI18n();
  const pathname = usePathname();
  return (
    <nav aria-label={t("admin.menu.label")} className="space-y-5">
      {groups(ADMIN_NAV_ITEMS.filter(({ id }) => pages.includes(id))).map((items) => {
        const { group } = items[0];
        const headingId = group && `menu-${place}-${group}`;
        return (
          <div key={items[0].id}>
            {group ? (
              <h2 id={headingId} className="pb-1 text-fine text-ink-2">
                {t(`admin.menu.groups.${group}`)}
              </h2>
            ) : null}
            <ul aria-labelledby={headingId}>
              {items.map(({ href, id, kind }) => {
                const active = isNavItemActive(pathname, href);
                return (
                  <li key={href} className="relative">
                    {active ? (
                      // It moves to the next item, because both carry the same name.
                      <ViewTransition name={`menu-bar-${place}`} share="glide" default="none">
                        <span aria-hidden="true" className="absolute inset-y-2 -left-5 w-1 bg-ink" />
                      </ViewTransition>
                    ) : null}
                    <Link
                      href={href}
                      onClick={() => {
                        endPageTransition();
                        onNavigate?.();
                      }}
                      transitionTypes={["page"]}
                      aria-current={active ? "page" : undefined}
                      className={clsx(
                        "flex min-h-11 items-center underline-offset-4 lg:min-h-9 lg:text-small",
                        active ? "font-semibold" : "hover:underline",
                      )}
                    >
                      <span data-kind={kind} className={clsx(kind && "mark")}>
                        {t(`admin.nav.${id}.label`)}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}
