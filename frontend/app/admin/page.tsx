import type { ReactNode } from "react";
import Link from "next/link";

import { ButtonLink } from "@/components/admin/ui/button";
import { Card } from "@/components/admin/ui/card";
import { fetchLeads, fetchProfile, fetchProjects, fetchServices, fetchSkills } from "@/lib/admin-api";
import { adminMetadata } from "@/lib/admin-metadata";
import { getI18n } from "@/lib/i18n/server";

export const generateMetadata = adminMetadata("/admin");

export default async function AdminDashboardPage() {
  const [profile, skills, services, projects, leads] = await Promise.all([
    fetchProfile(),
    fetchSkills(),
    fetchServices(),
    fetchProjects(),
    fetchLeads({ limit: 3 }),
  ]);
  const { t, format } = await getI18n();
  const activeServices = services.filter((service) => service.is_active);

  return (
    <div className="space-y-6">
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric href="/admin/services" label={t("admin.dashboard.activeServices")} value={t("admin.dashboard.countOf", { count: format.number(activeServices.length), total: format.number(services.length) })} />
        <Metric href="/admin/projects" label={t("admin.nav.projects.label")} value={format.number(projects.length)} />
        <Metric href="/admin/skills" label={t("admin.nav.skills.label")} value={format.number(skills.length)} />
        <Metric href="/admin/leads" label={t("admin.nav.leads.label")} value={format.number(leads.total)} />
      </ul>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title={t("admin.nav.profile.label")} actions={<More href="/admin/profile">{profile ? t("admin.dashboard.editProfile") : t("admin.dashboard.fillProfile")}</More>}>
          {profile ? (
            <dl className="space-y-2 text-sm">
              {(
                [
                  [t("admin.dashboard.name"), profile.name],
                  [t("admin.dashboard.jobTitle"), profile.title],
                  [t("admin.dashboard.email"), profile.email],
                  [t("admin.dashboard.location"), profile.location],
                  [t("admin.dashboard.updated"), format.date(profile.updated_at)],
                ] as const
              ).map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4">
                  <dt className="shrink-0 text-muted-foreground">{label}</dt>
                  <dd className="min-w-0 break-words text-right font-medium text-foreground">{value || "–"}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">{t("admin.dashboard.noProfile")}</p>
          )}
        </Card>

        <Card title={t("admin.dashboard.latestLeads")} actions={<More href="/admin/leads">{t("admin.dashboard.allLeads")}</More>}>
          <RecordList
            empty={t("admin.dashboard.noLeads")}
            items={leads.items.map((lead) => ({
              id: lead.id,
              title: lead.name || lead.email || t("admin.leads.noName"),
              detail: format.dateTime(lead.createdAt),
            }))}
          />
        </Card>

        <Card title={t("admin.dashboard.topServices")} actions={<More href="/admin/services">{t("admin.dashboard.manageServices")}</More>}>
          <RecordList
            empty={t("admin.dashboard.noServices")}
            items={activeServices.slice(0, 3).map((service) => ({
              id: service.id,
              title: service.name,
              detail: format.priceRange({ min: service.price_min, max: service.price_max, currency: service.currency }),
            }))}
          />
        </Card>

        <Card title={t("admin.dashboard.topProjects")} actions={<More href="/admin/projects">{t("admin.dashboard.manageProjects")}</More>}>
          <RecordList
            empty={t("admin.dashboard.noProjects")}
            items={projects.slice(0, 3).map((project) => ({
              id: project.id,
              title: project.title,
              detail: project.category || t("admin.dashboard.noCategory"),
            }))}
          />
        </Card>
      </div>
    </div>
  );
}

function Metric({ href, label, value }: { href: string; label: string; value: string }) {
  return (
    <li>
      <Link
        href={href}
        className="block rounded-2xl border border-border bg-card p-5 shadow-sm transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="block text-sm text-muted-foreground">{label}</span>
        <span className="mt-2 block text-2xl font-semibold text-foreground">{value}</span>
      </Link>
    </li>
  );
}

function More({ href, children }: { href: string; children: ReactNode }) {
  return (
    <ButtonLink href={href} variant="secondary" size="sm">
      {children}
    </ButtonLink>
  );
}

function RecordList({ items, empty }: { items: { id: string; title: string; detail: string }[]; empty: string }) {
  if (items.length === 0) {
    return <p className="text-sm text-muted-foreground">{empty}</p>;
  }
  return (
    <ul className="divide-y divide-border text-sm">
      {items.map((item) => (
        <li key={item.id} className="py-2 first:pt-0 last:pb-0">
          <p className="break-words font-medium text-foreground">{item.title}</p>
          <p className="text-muted-foreground">{item.detail}</p>
        </li>
      ))}
    </ul>
  );
}
