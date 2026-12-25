import type { Metadata } from "next";
import Link from "next/link";

import { Desk } from "@/components/Desk";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { Wordmark } from "@/components/Wordmark";
import { I18nProvider } from "@/lib/i18n/client";
import { homePath } from "@/lib/i18n/config";
import { getI18n, getMessages } from "@/lib/i18n/server";
import { safeAdminPath } from "@/lib/safe-path";

import { LoginForm } from "./LoginForm";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("login.pageTitle"), description: t("login.pageDescription"), robots: { index: false } };
}

type LoginPageProps = { searchParams: Promise<{ next?: string | string[]; ended?: string }> };

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const { next, ended } = await searchParams;
  const { t, locale } = await getI18n();
  const requested = Array.isArray(next) ? next[0] : next;

  return (
    <main className="min-h-dvh lg:grid lg:grid-cols-[26rem_minmax(0,1fr)] xl:grid-cols-[31rem_minmax(0,1fr)]">
      <div className="flex flex-col gap-10 bg-ask px-5 pt-5 pb-8 sm:px-8 lg:gap-[18vh]">
        <Link href={homePath(locale)} className="q-4 inline-flex min-h-11 w-fit items-center">
          <Wordmark />
        </Link>
        <div className="space-y-4">
          <h1 className="q-2">{t("login.title")}</h1>
          <p className="max-w-[27em] text-lead">{t("login.description")}</p>
        </div>
        <Desk pose="tidy" className="hidden min-h-0 flex-1 lg:grid" />
      </div>
      <div className="px-5 py-10 sm:px-8 lg:px-14 lg:pt-[calc(1.25rem+2.75rem+18vh)]">
        <div className="max-w-96 space-y-6">
          {requested ? <p role="status">{t(ended ? "errors.sessionEnded" : "login.signInFirst")}</p> : null}
          <I18nProvider messages={await getMessages("login", "errors")}>
            <LoginForm nextPath={safeAdminPath(requested)} />
          </I18nProvider>
          <div className="flex flex-wrap items-center gap-x-6 border-t border-rule pt-3">
            <Link href={homePath(locale)} className="inline-flex min-h-11 items-center text-small font-semibold underline underline-offset-4">
              {t("login.back")}
            </Link>
            <LanguageSwitcher />
          </div>
        </div>
      </div>
    </main>
  );
}
