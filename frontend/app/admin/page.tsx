import type { ReactNode } from "react";
import Link from "next/link";

import { ConversationLine } from "@/components/admin/ConversationsList";
import { Mark } from "@/components/admin/ui/mark";
import { fetchConversations, fetchLeads, fetchProfile, fetchProjects, fetchServices, fetchSkills } from "@/lib/admin-api";
import { adminMetadata } from "@/lib/admin-metadata";
import { getI18n } from "@/lib/i18n/server";
import type { LineKind } from "@/lib/marks";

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
  const { t, format } = await getI18n();
  const activeServices = services.filter((service) => service.is_active);

  return (
    <div className="space-y-14">
      <div className="grid gap-x-12 gap-y-12 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Counted href="/admin/chats" title={t("admin.nav.chats.label")} count={format.number(conversations.total)}>
          {conversations.items.length === 0 ? (
            <p className="border-t border-rule py-4 text-ink-2">{t("admin.chats.empty")}</p>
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
            <p className="border-t border-rule py-4 text-ink-2">{t("admin.dashboard.noLeads")}</p>
          ) : (
            <ul>
              {leads.items.map((lead) => (
                <li key={lead.id} className="border-t border-rule py-3.5">
                  <p className="flex flex-wrap items-baseline justify-between gap-x-4">
                    <span className="min-w-0 font-semibold break-words">{lead.name || lead.email || t("admin.leads.noName")}</span>
                    <time dateTime={lead.createdAt} className="text-small text-ink-2">
                      {format.relativeTime(lead.createdAt)}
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
          <Material href="/admin/profile" title={profile ? t("admin.nav.profile.label") : t("admin.dashboard.fillProfile")}>
            {profile ? [profile.name, profile.title, profile.location].filter(Boolean).join(", ") : t("admin.dashboard.noProfile")}
          </Material>
          <Material
            href="/admin/services"
            title={t("admin.nav.services.label")}
            count={t("admin.dashboard.countOf", { count: format.number(activeServices.length), total: format.number(services.length) })}
          >
            <Names kind="service" names={activeServices.map(({ name }) => name)} empty={t("admin.dashboard.noServices")} />
          </Material>
          <Material href="/admin/projects" title={t("admin.nav.projects.label")} count={format.number(projects.length)}>
            <Names kind="project" names={projects.map(({ title }) => title)} empty={t("admin.dashboard.noProjects")} />
          </Material>
          <Material href="/admin/skills" title={t("admin.nav.skills.label")} count={format.number(skills.length)}>
            <Names kind="skill" names={skills.map(({ name }) => name)} empty={t("content.skills.empty")} />
          </Material>
        </dl>
      </section>
    </div>
  );
}

function Counted({ href, title, count, children }: { href: string; title: string; count: string; children: ReactNode }) {
  return (
    <section className="space-y-4 border-t border-ink pt-5">
      <h2 className="q-3">
        <Link href={href} className="underline-offset-4 hover:underline hover:decoration-2">
          {title} <span className="text-ink-2">{count}</span>
        </Link>
      </h2>
      {children}
    </section>
  );
}

function Material({ href, title, count, children }: { href: string; title: string; count?: string; children: ReactNode }) {
  return (
    <div className="grid gap-x-10 gap-y-1 border-t border-rule py-4 sm:grid-cols-[13rem_minmax(0,1fr)]">
      <dt>
        <Link href={href} className="group inline-flex min-h-11 items-center gap-2 sm:min-h-0">
          <span className="font-semibold underline decoration-control underline-offset-4 group-hover:decoration-ink">{title}</span>
          {count ? <span className="text-ink-2">{count}</span> : null}
        </Link>
      </dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

/** The names in the colour that answers mark them with. */
function Names({ kind, names, empty }: { kind: LineKind; names: string[]; empty: string }) {
  if (names.length === 0) return <span className="text-ink-2">{empty}</span>;
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1">
      {names.map((name, index) => (
        <li key={index}>
          <Mark kind={kind}>{name}</Mark>
        </li>
      ))}
    </ul>
  );
}
