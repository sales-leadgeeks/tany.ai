import type { Metadata } from "next";

import { ADMIN_NAV_ITEMS, findNavItem } from "./admin-nav";
import { getI18n } from "./i18n/server";

/** Page metadata for an admin route, e.g. `export const generateMetadata = adminMetadata("/admin/skills")`. */
export function adminMetadata(href: string) {
  return async (): Promise<Metadata> => {
    const { t } = await getI18n();
    const { id } = findNavItem(href) ?? ADMIN_NAV_ITEMS[0];
    return {
      title: t("admin.title", { page: t(`admin.nav.${id}.label`) }),
      description: t(`admin.nav.${id}.description`),
    };
  };
}
