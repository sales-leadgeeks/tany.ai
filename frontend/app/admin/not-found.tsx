import { ButtonLink } from "@/components/admin/ui/button";
import { Card } from "@/components/admin/ui/card";
import { getI18n } from "@/lib/i18n/server";

export default async function AdminNotFound() {
  const { t } = await getI18n();
  return (
    <Card title={t("admin.notFound.title")}>
      <div className="space-y-4 text-sm text-muted-foreground">
        <p>{t("admin.notFound.description")}</p>
        <ButtonLink href="/admin">{t("admin.error.dashboard")}</ButtonLink>
      </div>
    </Card>
  );
}
