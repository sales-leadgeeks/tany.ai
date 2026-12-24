import {
  BarChart3,
  Bot,
  Brain,
  BriefcaseBusiness,
  FolderKanban,
  Globe,
  Inbox,
  LayoutDashboard,
  MessagesSquare,
  Plug,
  Settings,
  Sparkles,
  UserRound,
  type LucideIcon,
} from "lucide-react";

import type { Messages } from "@/messages";

export type AdminNavItem = {
  href: string;
  /** Selects the label and the description in the messages under "admin.nav". */
  id: keyof Messages["admin"]["nav"];
  icon: LucideIcon;
  /** Concerns the whole installation: hidden from the admin of a single site. */
  installation?: "always" | "multi-tenant";
};

/** Single source for the admin menu, page headings and page titles. */
export const ADMIN_NAV_ITEMS: AdminNavItem[] = [
  { href: "/admin", id: "dashboard", icon: LayoutDashboard },
  { href: "/admin/profile", id: "profile", icon: UserRound },
  { href: "/admin/skills", id: "skills", icon: Sparkles },
  { href: "/admin/services", id: "services", icon: BriefcaseBusiness },
  { href: "/admin/projects", id: "projects", icon: FolderKanban },
  { href: "/admin/leads", id: "leads", icon: Inbox },
  { href: "/admin/chats", id: "chats", icon: MessagesSquare },
  { href: "/admin/integrations", id: "integrations", icon: Plug },
  { href: "/admin/ai", id: "ai", icon: Bot, installation: "always" },
  { href: "/admin/personalization", id: "personalization", icon: Brain },
  { href: "/admin/analytics", id: "analytics", icon: BarChart3 },
  { href: "/admin/sites", id: "sites", icon: Globe, installation: "multi-tenant" },
  { href: "/admin/settings", id: "settings", icon: Settings },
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
