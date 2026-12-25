import { ButtonLink } from "@/components/admin/ui/button";
import { Section } from "@/components/admin/ui/section";
import { getI18n } from "@/lib/i18n/server";

export default async function AdminNotFound() {
  const { t } = await getI18n();
  return (
    <Section title={t("admin.notFound.title")}>
      <div className="space-y-4 max-w-[34rem]">
        <p>{t("admin.notFound.description")}</p>
        <ButtonLink href="/admin">{t("admin.error.dashboard")}</ButtonLink>
      </div>
    </Section>
  );
}
