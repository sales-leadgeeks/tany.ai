import { SettingsTheme } from "@/components/admin/SettingsTheme";
import { Card } from "@/components/admin/ui/card";
import { adminMetadata } from "@/lib/admin-nav";

export const metadata = adminMetadata("/admin/settings");

export default function SettingsPage() {
  return (
    <Card title="Tema" description="Berlaku untuk panel admin dan situs publik di browser ini.">
      <SettingsTheme />
    </Card>
  );
}
