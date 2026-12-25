"use client";

import { useState, useTransition } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z, type ZodType } from "zod";

import { Form } from "@/components/ui/Form";
import type { ActionResult } from "@/lib/action-result";
import { applyFieldErrors } from "@/lib/form-errors";
import { useI18n } from "@/lib/i18n/client";
import type { Site } from "@/lib/types/admin";
import { newSiteSchema, siteSchema, type NewSiteFormValues, type SiteFormValues } from "@/lib/validators";

import { StringListInput } from "./StringListInput";
import { Button } from "./ui/button";
import { Section } from "./ui/section";
import { useConfirm } from "./ui/confirm";
import { Field } from "./ui/field";
import { Input } from "./ui/input";
import { PasswordInput } from "./ui/password-input";
import { StatusMessage, type Status } from "./ui/status-message";

type SitesManagerProps = {
  sites: Site[];
  createSite: (values: NewSiteFormValues) => Promise<ActionResult<Site>>;
  updateSite: (args: { id: string; values: SiteFormValues }) => Promise<ActionResult<Site>>;
  deleteSite: (args: { id: string }) => Promise<ActionResult<null>>;
};

/** What the forms edit. The admin account exists only while a site is created. */
type SiteForm = SiteFormValues & { adminEmail: string; adminPassword: string };

export function SitesManager({ sites, createSite, updateSite, deleteSite }: SitesManagerProps) {
  const { t, format } = useI18n();
  const [status, setStatus] = useState<Status>(null);
  const [editing, setEditing] = useState<Site | "new" | null>(null);
  const [busy, startTransition] = useTransition();

  // The actions refresh the page, so the list always shows what is stored.
  const run = <T,>(task: () => Promise<ActionResult<T>>, onError?: (errors?: Record<string, string>) => void) => {
    setStatus(null);
    startTransition(async () => {
      const result = await task();
      setStatus({ type: result.success ? "success" : "error", message: result.success ? (result.message ?? "") : result.error });
      if (result.success) setEditing(null);
      else onError?.(result.fieldErrors);
    });
  };

  const { confirm, dialog } = useConfirm();
  const remove = async (site: Site) => {
    const yes = await confirm({
      title: t("admin.sites.confirmDelete", { name: site.name }),
      description: t("admin.sites.deleteHint"),
      action: t("admin.sites.delete"),
      danger: true,
      typed: { label: t("admin.sites.typeName"), text: site.name },
    });
    if (!yes) return;
    run(() => deleteSite({ id: site.id }));
  };

  return (
    <div className="space-y-6">
      {dialog}
      <StatusMessage status={status} />
      {editing === "new" ? (
        <SiteEditor
          busy={busy}
          onCancel={() => setEditing(null)}
          onSubmit={(values, onError) => run(() => createSite(values), onError)}
        />
      ) : (
        <Button onClick={() => setEditing("new")} disabled={busy || editing !== null}>
          {t("admin.sites.add")}
        </Button>
      )}
      <ul>
        {sites.map((site) => (
          <li key={site.id}>
            {typeof editing === "object" && editing?.id === site.id ? (
              <SiteEditor
                site={site}
                busy={busy}
                onCancel={() => setEditing(null)}
                onSubmit={({ name, domains }, onError) =>
                  run(() => updateSite({ id: site.id, values: { name, domains } }), onError)
                }
              />
            ) : (
              <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 border-t border-rule py-5">
                <div className="min-w-0 space-y-0.5">
                  <h2 className="font-semibold break-words">{site.name}</h2>
                  <p className="break-words">{site.domains.length ? site.domains.join(", ") : t("admin.sites.noDomain")}</p>
                  <p className="text-small break-words text-ink-2">
                    {site.isDefault ? `${t("admin.sites.first")}. ` : null}
                    {t("admin.sites.admins", { emails: site.admins.join(", ") })}, {t("admin.sites.since", { date: format.date(site.createdAt) })}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    aria-label={`${t("admin.sites.change")}: ${site.name}`}
                    onClick={() => setEditing(site)}
                    disabled={busy || editing !== null}
                  >
                    {t("admin.sites.change")}
                  </Button>
                  {site.isDefault ? null : (
                    <Button
                      size="sm"
                      variant="danger"
                      aria-label={`${t("admin.sites.delete")}: ${site.name}`}
                      onClick={() => remove(site)}
                      disabled={busy}
                    >
                      {t("admin.sites.delete")}
                    </Button>
                  )}
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

type SiteEditorProps = {
  site?: Site;
  busy: boolean;
  onSubmit: (values: SiteForm, onError: (errors?: Record<string, string>) => void) => void;
  onCancel: () => void;
};

function SiteEditor({ site, busy, onSubmit, onCancel }: SiteEditorProps) {
  const { t } = useI18n();
  const defaultValues: SiteForm = { name: site?.name ?? "", domains: site?.domains.length ? site.domains : [""], adminEmail: "", adminPassword: "" };
  const schema: ZodType<SiteForm, SiteForm> = site
    ? siteSchema(t).extend({ adminEmail: z.string(), adminPassword: z.string() })
    : newSiteSchema(t);
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<SiteForm>({
    resolver: zodResolver(schema),
    defaultValues,
  });

  return (
    <Form onSubmit={handleSubmit((values) => onSubmit(values, (problems) => applyFieldErrors(setError, Object.keys(defaultValues), problems)))}>
      <Section layout="side" title={site ? t("admin.sites.edit") : t("admin.sites.add")} className="mb-10">
        <div className="max-w-[40rem] space-y-5">
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label={t("admin.sites.name")} required error={errors.name?.message} hint={site ? undefined : t("admin.sites.nameHint")}>
              <Input autoFocus {...register("name")} />
            </Field>
            <div className="space-y-1.5">
              <Controller
                control={control}
                name="domains"
                render={({ field }) => (
                  <StringListInput
                    label={t("admin.sites.domains")}
                    itemLabel={t("admin.sites.domain")}
                    addLabel={t("admin.sites.addDomain")}
                    placeholder="example.com"
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    errors={Array.isArray(errors.domains) ? errors.domains : undefined}
                  />
                )}
              />
              <p className="text-fine text-ink-2">{t("admin.sites.domainHint")}</p>
              {errors.domains?.message ?? errors.domains?.root?.message ? (
                <p role="alert" className="text-fine font-semibold text-danger">
                  {errors.domains?.message ?? errors.domains?.root?.message}
                </p>
              ) : null}
            </div>
          </div>
          {site ? null : (
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label={t("admin.sites.adminEmail")} required error={errors.adminEmail?.message}>
                <Input type="email" autoComplete="off" {...register("adminEmail")} />
              </Field>
              <Field label={t("admin.sites.adminPassword")} required error={errors.adminPassword?.message} hint={t("admin.sites.passwordHint")}>
                <PasswordInput autoComplete="new-password" {...register("adminPassword")} />
              </Field>
            </div>
          )}
          <div className="flex gap-2">
            <Button type="submit" disabled={busy}>
              {site ? t("admin.sites.save") : t("admin.sites.create")}
            </Button>
            <Button variant="quiet" onClick={onCancel} disabled={busy}>
              {t("admin.sites.cancel")}
            </Button>
          </div>
        </div>
      </Section>
    </Form>
  );
}
