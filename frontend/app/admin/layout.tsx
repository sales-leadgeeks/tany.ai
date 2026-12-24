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
      <a
        href="#admin-main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-indigo-600 focus:px-4 focus:py-2 focus:text-sm focus:text-white"
      >
        {t("common.skipToContent")}
      </a>
      <div className="flex min-h-screen bg-background text-foreground transition-colors duration-300">
        <AdminSidebar email={user.email} pages={pages} />
        <div className="flex min-w-0 flex-1 flex-col">
          <AdminHeader email={user.email} pages={pages} />
          <main id="admin-main" className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-8">
            {children}
          </main>
        </div>
      </div>
    </ToastProvider>
    </I18nProvider>
  );
}
