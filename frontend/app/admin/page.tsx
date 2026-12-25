import type { ReactNode } from "react";
import Link from "next/link";
import { clsx } from "clsx";

import { ConversationLine } from "@/components/admin/ConversationsList";
import { ButtonLink } from "@/components/admin/ui/button";
import { StepMark } from "@/components/admin/ui/steps";
import { fetchConversations, fetchLeads, fetchProfile, fetchProjects, fetchServices, fetchSkills } from "@/lib/admin-api";
import { adminMetadata } from "@/lib/admin-metadata";
import { homePath } from "@/lib/i18n/config";
import { getI18n } from "@/lib/i18n/server";

export const generateMetadata = adminMetadata("/admin");

/** First what visitors asked and wrote, then what the assistant answers with. */
export default async function AdminDashboardPage() {
  const [profile, skills, services, projects, leads, conversations] = await Promise.all([
    fetchProfile(),
    fetchSkills(),
    fetchServices(),
    fetchProjects(),
    fetchLeads({ limit: 4 }),
    fetchConversations({ limit: 6 }),
  ]);
  const { t, format, locale } = await getI18n();
  const activeServices = services.filter((service) => service.is_active);

  return (
    <div className="space-y-14">
      <div className="grid gap-x-12 gap-y-12 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Counted href="/admin/chats" title={t("admin.nav.chats.label")} count={format.number(conversations.total)} className="self-start bg-ask px-5 pb-2">
          {conversations.items.length === 0 ? (
            <div className="space-y-3 border-t border-ask-rule py-4">
              <p>{t("admin.chats.empty")}</p>
              <p className="text-small text-ask-ink-2">{t("admin.chats.emptyHint")}</p>
              <ButtonLink href={homePath(locale)} variant="secondary">
                {t("admin.chats.tryIt")}
              </ButtonLink>
            </div>
          ) : (
            <ul>
              {conversations.items.map((conversation) => (
                <ConversationLine key={conversation.id} conversation={conversation} />
              ))}
            </ul>
          )}
        </Counted>

        <Counted href="/admin/leads" title={t("admin.nav.leads.label")} count={format.number(leads.total)}>
          {leads.items.length === 0 ? (
            <div className="space-y-3 border-t border-rule py-4">
              <p>{t("admin.leads.empty")}</p>
              <p className="text-small text-ink-2">{t("admin.leads.emptyHint")}</p>
              <ButtonLink href={`${homePath(locale)}#contact`} variant="secondary">
                {t("admin.leads.openForm")}
              </ButtonLink>
            </div>
          ) : (
            <ul>
              {leads.items.map((lead) => (
                <li key={lead.id} className="border-t border-rule py-3.5">
                  <p className="flex flex-wrap items-baseline justify-between gap-x-4">
                    <span className="min-w-0 font-semibold break-words">{lead.name || lead.email || t("admin.leads.noName")}</span>
                    <time dateTime={lead.createdAt} className="text-small text-ink-2">
                      {format.dateTime(lead.createdAt)}
                    </time>
                  </p>
                  <p className="line-clamp-2 text-small break-words text-ink-2">{lead.message}</p>
                </li>
              ))}
            </ul>
          )}
        </Counted>
      </div>

      <section aria-labelledby="material" className="border-t border-ink pt-5">
        <h2 id="material" className="q-3">
          {t("admin.menu.groups.answers")}
        </h2>
        <dl className="mt-5">
          <Material href="/admin/profile" title={t("admin.nav.profile.label")} todo={t("admin.dashboard.fillProfile")} done={Boolean(profile)}>
            {profile ? [profile.name, profile.title, profile.location].filter(Boolean).join(", ") : t("admin.dashboard.noProfile")}
          </Material>
          <Material
            href="/admin/services"
            title={t("admin.nav.services.label")}
            count={t("admin.dashboard.countOf", { count: format.number(activeServices.length), total: format.number(services.length) })}
            todo={t("content.services.add")}
            done={activeServices.length > 0}
          >
            {activeServices.length ? format.list(activeServices.map(({ name }) => name)) : t("admin.dashboard.noServices")}
          </Material>
          <Material href="/admin/projects" title={t("admin.nav.projects.label")} count={format.number(projects.length)} todo={t("content.projects.add")} done={projects.length > 0}>
            {projects.length ? format.list(projects.map(({ title }) => title)) : t("admin.dashboard.noProjects")}
          </Material>
          <Material href="/admin/skills" title={t("admin.nav.skills.label")} count={format.number(skills.length)} todo={t("content.skills.write")} done={skills.length > 0}>
            {skills.length ? format.list(skills.map(({ name }) => name)) : t("content.skills.empty")}
          </Material>
        </dl>
      </section>
    </div>
  );
}

type CountedProps = { href: string; title: string; count: string; className?: string; children: ReactNode };

function Counted({ href, title, count, className, children }: CountedProps) {
  return (
    <section className={clsx("space-y-4 border-t border-ink pt-5", className)}>
      <h2 className="q-3">
        <Link href={href} className="underline-offset-4 hover:underline hover:decoration-2">
          {title} <span className="font-normal">{count}</span>
        </Link>
      </h2>
      {children}
    </section>
  );
}

type MaterialProps = { href: string; title: string; count?: string; /** What to do as long as it is missing. */ todo: string; done: boolean; children: ReactNode };

/** One thing that the assistant answers with. A check says that it is there. */
function Material({ href, title, count, todo, done, children }: MaterialProps) {
  return (
    <div className="grid gap-x-10 gap-y-2 border-t border-rule py-4 sm:grid-cols-[15rem_minmax(0,1fr)_auto] sm:items-center">
      <dt className="flex items-center gap-3">
        <StepMark done={done} />
        <Link href={href} className="group inline-flex min-h-11 items-center gap-2 sm:min-h-0">
          <span className="font-semibold underline decoration-control underline-offset-4 group-hover:decoration-ink">{title}</span>
          {count ? <span className="text-ink-2">{count}</span> : null}
        </Link>
      </dt>
      <dd className="min-w-0 text-small break-words max-sm:pl-10">{children}</dd>
      {done ? null : (
        <dd className="max-sm:pl-10">
          <ButtonLink href={href} variant="secondary" size="sm">
            {todo}
          </ButtonLink>
        </dd>
      )}
    </div>
  );
}
