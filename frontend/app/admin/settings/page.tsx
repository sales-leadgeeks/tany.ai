import { SettingsSecurity } from "@/components/admin/SettingsSecurity";
import { SettingsTheme } from "@/components/admin/SettingsTheme";
import { Card } from "@/components/admin/ui/card";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { adminMetadata } from "@/lib/admin-metadata";
import { requireAdminOrRedirect } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";

import { changePasswordAction, logoutAllAction } from "./actions";

export const generateMetadata = adminMetadata("/admin/settings");

export default async function SettingsPage() {
  const user = await requireAdminOrRedirect();
  const { t } = await getI18n();
  return (
    <div className="space-y-6">
      <SettingsSecurity email={user.email} changePassword={changePasswordAction} logoutAll={logoutAllAction} />
      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <Card title={t("admin.settings.theme.title")} description={t("admin.settings.theme.description")}>
          <SettingsTheme />
        </Card>
        <Card title={t("admin.settings.language.title")} description={t("admin.settings.language.description")}>
          <LanguageSwitcher className="-ml-2 text-link focus-visible:ring-ring" />
        </Card>
      </div>
    </div>
  );
}
