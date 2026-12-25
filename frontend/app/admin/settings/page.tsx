import { SettingsSecurity } from "@/components/admin/SettingsSecurity";
import { SettingsTheme } from "@/components/admin/SettingsTheme";
import { Section } from "@/components/admin/ui/section";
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
    <div className="space-y-12">
      <SettingsSecurity email={user.email} changePassword={changePasswordAction} logoutAll={logoutAllAction} />
      <Section layout="side" title={t("admin.settings.theme.title")} description={t("admin.settings.theme.description")}>
        <SettingsTheme />
      </Section>
      <Section layout="side" title={t("admin.settings.language.title")} description={t("admin.settings.language.description")}>
        <LanguageSwitcher />
      </Section>
    </div>
  );
}
