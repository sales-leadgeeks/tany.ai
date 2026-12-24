"use client";

import { useEffect } from "react";

import { Button } from "@/components/admin/ui/button";
import { StandalonePage } from "@/components/StandalonePage";
import { useI18n } from "@/lib/i18n/client";

type ErrorPageProps = { error: Error & { digest?: string }; retry: () => void };

export default function ErrorPage({ error, retry }: ErrorPageProps) {
  const { t } = useI18n();

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <StandalonePage
      title={t("common.failure.title")}
      description={[t("common.failure.description"), error.digest && t("common.failure.code", { code: error.digest })].filter(Boolean).join(" ")}
      actions={<Button onClick={() => retry()}>{t("common.retry")}</Button>}
    />
  );
}
