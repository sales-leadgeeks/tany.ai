import { SettingsSecurity } from "@/components/admin/SettingsSecurity";
import { SettingsTheme } from "@/components/admin/SettingsTheme";
import { Card } from "@/components/admin/ui/card";
import { adminMetadata } from "@/lib/admin-nav";
import { requireAdminOrRedirect } from "@/lib/auth";

import { changePasswordAction, logoutAllAction } from "./actions";

export const metadata = adminMetadata("/admin/settings");

export default async function SettingsPage() {
  const user = await requireAdminOrRedirect();
  return (
    <div className="space-y-6">
      <SettingsSecurity email={user.email} changePassword={changePasswordAction} logoutAll={logoutAllAction} />
      <Card title="Tema" description="Berlaku untuk panel admin dan situs publik di browser ini.">
        <SettingsTheme />
      </Card>
    </div>
  );
}
