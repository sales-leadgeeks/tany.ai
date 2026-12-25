import type { Messages } from "@/messages";

import type { LineKind } from "./marks";

export type AdminNavGroup = keyof Messages["admin"]["menu"]["groups"];

export type AdminNavItem = {
  href: string;
  /** Selects the label and the description in the messages under "admin.nav". */
  id: keyof Messages["admin"]["nav"];
  /** What the page is about: what came in, what answers are made of, or how they are made. */
  group?: AdminNavGroup;
  /** Lines of this kind are marked in this colour, wherever an answer names them. */
  kind?: LineKind;
  /** Concerns the whole installation: hidden from the admin of a single site. */
  installation?: "always" | "multi-tenant";
};

/** Single source for the admin menu, page headings and page titles. */
export const ADMIN_NAV_ITEMS: AdminNavItem[] = [
  { href: "/admin", id: "dashboard" },
  { href: "/admin/chats", id: "chats", group: "visitors" },
  { href: "/admin/leads", id: "leads", group: "visitors" },
  { href: "/admin/profile", id: "profile", group: "answers" },
  { href: "/admin/services", id: "services", group: "answers", kind: "service" },
  { href: "/admin/projects", id: "projects", group: "answers", kind: "project" },
  { href: "/admin/skills", id: "skills", group: "answers", kind: "skill" },
  { href: "/admin/integrations", id: "integrations", group: "answers" },
  { href: "/admin/ai", id: "ai", group: "assistant", installation: "always" },
  { href: "/admin/personalization", id: "personalization", group: "assistant" },
  { href: "/admin/analytics", id: "analytics", group: "assistant" },
  { href: "/admin/sites", id: "sites", installation: "multi-tenant" },
  { href: "/admin/settings", id: "settings" },
];

/** The pages that an account may use. */
export function visibleNavItems(account: { runsInstallation: boolean; multiTenant: boolean }): AdminNavItem["id"][] {
  return ADMIN_NAV_ITEMS.filter(
    ({ installation }) =>
      !installation || (account.runsInstallation && (installation === "always" || account.multiTenant)),
  ).map(({ id }) => id);
}

export function isNavItemActive(pathname: string, href: string): boolean {
  if (href === "/admin") {
    return pathname === "/admin";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function findNavItem(pathname: string): AdminNavItem {
  return ADMIN_NAV_ITEMS.find((item) => isNavItemActive(pathname, item.href)) ?? ADMIN_NAV_ITEMS[0];
}
