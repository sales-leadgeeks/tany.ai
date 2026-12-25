"use client";

import Link from "next/link";

import { Wordmark } from "@/components/Wordmark";
import type { AdminNavItem } from "@/lib/admin-nav";
import { useI18n } from "@/lib/i18n/client";
import { homePath } from "@/lib/i18n/config";

import { AdminNav } from "./AdminNav";

type AccountProps = { email: string };

/** Who is signed in, and the way out to the site that visitors see. */
export function Account({ email }: AccountProps) {
  const { t, locale } = useI18n();
  return (
    <div className="space-y-1 border-t border-rule pt-3 text-small">
      <Link href={homePath(locale)} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4 lg:min-h-8">
        {t("admin.publicSite")}
      </Link>
      <p className="text-fine text-ink-2">
        {t("admin.signedInAs")} <span className="block break-all">{email}</span>
      </p>
    </div>
  );
}

export function AdminSidebar({ email, pages }: { email: string; pages: AdminNavItem["id"][] }) {
  return (
    <aside className="hidden bg-shade px-5 py-5 lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:gap-6 lg:overflow-y-auto">
      <Link href="/admin" className="q-4 w-fit">
        <Wordmark />
      </Link>
      <div className="flex-1">
        <AdminNav pages={pages} place="side" />
      </div>
      <Account email={email} />
    </aside>
  );
}
