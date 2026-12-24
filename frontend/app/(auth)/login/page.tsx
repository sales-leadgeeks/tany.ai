import type { Metadata } from "next";
import Link from "next/link";

import { LogoMark } from "@/components/LogoMark";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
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
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-6 py-16 text-slate-100">
      <div className="w-full max-w-md space-y-8">
        <div className="flex flex-col items-center gap-4 text-center">
          <LogoMark className="h-10 w-10" />
          <div>
            <h1 className="text-xl font-semibold text-white">{t("login.title")}</h1>
            <p className="mt-2 text-sm text-slate-300">
              {t("login.description")}
            </p>
          </div>
        </div>

        <div className="space-y-6 rounded-3xl border border-white/10 bg-slate-900 p-8 shadow-xl shadow-black/40">
          {requested ? (
            <p role="status" className="rounded-md border border-indigo-400/40 bg-indigo-950 px-3 py-2 text-sm text-indigo-100">
              {t(ended ? "errors.sessionEnded" : "login.signInFirst")}
            </p>
          ) : null}
          <I18nProvider messages={await getMessages("login", "errors")}>
            <LoginForm nextPath={safeAdminPath(requested)} />
          </I18nProvider>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm text-slate-300">
          <Link href={homePath(locale)} className="font-medium text-indigo-200 underline underline-offset-2">
            {t("login.back")}
          </Link>
          <LanguageSwitcher className="text-indigo-200 focus-visible:ring-indigo-400" />
        </div>
      </div>
    </main>
  );
}
