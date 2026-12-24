import type { Metadata } from "next";

import { ButtonLink } from "@/components/admin/ui/button";
import { StandalonePage } from "@/components/StandalonePage";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return {
    title: `${t("common.forbidden.title")} · tany.ai`,
    description: t("common.forbidden.description"),
    robots: { index: false },
  };
}

export default async function ForbiddenPage() {
  const { t } = await getI18n();
  return (
    <StandalonePage
      code="403"
      title={t("common.forbidden.title")}
      description={t("common.forbidden.description")}
      actions={
        <>
          <ButtonLink href="/login">{t("common.forbidden.signIn")}</ButtonLink>
          <ButtonLink href="/" variant="secondary">
            {t("common.home")}
          </ButtonLink>
        </>
      }
    />
  );
}
