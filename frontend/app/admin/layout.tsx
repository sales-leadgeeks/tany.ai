import { ViewTransition } from "react";
import type { Metadata } from "next";

import { AdminHeader } from "@/components/admin/AdminHeader";
import { AdminSidebar } from "@/components/admin/AdminSidebar";
import { ToastProvider } from "@/components/admin/ToastProvider";
import { visibleNavItems } from "@/lib/admin-nav";
import { requireAdminOrRedirect } from "@/lib/auth";
import { I18nProvider } from "@/lib/i18n/client";
import { getI18n, getMessages } from "@/lib/i18n/server";
import { runsInstallation } from "@/lib/roles";
import { isMultiTenant } from "@/lib/site";

export const metadata: Metadata = { robots: { index: false, follow: false } };

type AdminLayoutProps = {
  children: React.ReactNode;
};

export default async function AdminLayout({ children }: AdminLayoutProps) {
  const user = await requireAdminOrRedirect();
  const { t } = await getI18n();
  const pages = visibleNavItems({ runsInstallation: runsInstallation(user.roles), multiTenant: isMultiTenant() });

  return (
    <I18nProvider messages={await getMessages("admin", "content", "insights", "errors")}>
      <ToastProvider>
        <a href="#admin-main" className="skip-link">
          {t("common.skipToContent")}
        </a>
        <div className="min-h-dvh lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
          <AdminSidebar email={user.email} pages={pages} />
          {/* Only the menu asks for this: searching and saving change the page in place. */}
          <ViewTransition update={{ page: "page", default: "none" }} default="none">
            <div className="min-w-0">
              <AdminHeader email={user.email} pages={pages} />
              <main id="admin-main" className="max-w-[76rem] px-5 pt-8 pb-16 sm:px-8 lg:px-12">
                {children}
              </main>
            </div>
          </ViewTransition>
        </div>
      </ToastProvider>
    </I18nProvider>
  );
}
