"use client";

import { useEffect } from "react";

import { Button, ButtonLink } from "@/components/admin/ui/button";
import { Section } from "@/components/admin/ui/section";
import { useI18n } from "@/lib/i18n/client";

type ErrorPageProps = { error: Error & { digest?: string }; retry: () => void };

/** Keeps the menu usable when one admin page fails to load. */
export default function AdminError({ error, retry }: ErrorPageProps) {
  const { t } = useI18n();

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <Section title={t("admin.error.title")}>
      <div role="alert" className="space-y-4 max-w-[34rem]">
        <p>{t("admin.error.description")}</p>
        {error.digest ? <p>{t("common.failure.code", { code: error.digest })}</p> : null}
        <div className="flex flex-wrap gap-3">
          <Button onClick={() => retry()}>{t("common.retry")}</Button>
          <ButtonLink href="/admin" variant="secondary">
            {t("admin.error.dashboard")}
          </ButtonLink>
        </div>
      </div>
    </Section>
  );
}
