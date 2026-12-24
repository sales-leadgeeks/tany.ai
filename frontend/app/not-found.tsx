import type { Metadata } from "next";

import { ButtonLink } from "@/components/admin/ui/button";
import { StandalonePage } from "@/components/StandalonePage";
import { homePath } from "@/lib/i18n/config";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: `${t("common.notFound.title")} · tany.ai`, description: t("common.notFound.description") };
}

export default async function NotFound() {
  const { t, locale } = await getI18n();
  return (
    <StandalonePage
      code="404"
      title={t("common.notFound.title")}
      description={t("common.notFound.description")}
      actions={<ButtonLink href={homePath(locale)}>{t("common.home")}</ButtonLink>}
    />
  );
}
