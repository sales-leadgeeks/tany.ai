"use client";

import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import type { ActionResult } from "@/lib/action-result";
import { useI18n } from "@/lib/i18n/client";
import { applyFieldErrors } from "@/lib/form-errors";
import { matchesSearch } from "@/lib/search";
import type { Service } from "@/lib/types/admin";
import { serviceSchema, type ServiceFormInput, type ServiceFormValues } from "@/lib/validators";

import { Form } from "@/components/ui/Form";
import { OrderedTable } from "./OrderedTable";
import { SaveBar } from "./SaveBar";
import { Button } from "./ui/button";
import { Section } from "./ui/section";
import { EmptyState } from "./ui/empty-state";
import { Field } from "./ui/field";
import { Input } from "./ui/input";
import { SearchInput } from "./ui/search-input";
import { Select } from "./ui/select";
import { StatusMessage } from "./ui/status-message";
import { Switch } from "./ui/switch";
import { Textarea } from "./ui/textarea";
import { useOrderedList } from "./useOrderedList";
import { useUnsavedChanges } from "./useUnsavedChanges";

type ServicesManagerProps = {
  initialServices: Service[];
  createService: (values: ServiceFormValues) => Promise<ActionResult<Service>>;
  updateService: (args: { id: string; values: ServiceFormValues }) => Promise<ActionResult<Service>>;
  deleteService: (args: { id: string }) => Promise<ActionResult<null>>;
  reorderService: (args: { items: { id: string; order: number }[] }) => Promise<ActionResult<null>>;
  toggleService: (args: { id: string; is_active?: boolean }) => Promise<ActionResult<Service>>;
};

type VisibilityFilter = "all" | "active" | "inactive";

export function ServicesManager({
  initialServices,
  createService,
  updateService,
  deleteService,
  reorderService,
  toggleService,
}: ServicesManagerProps) {
  const { t, format } = useI18n();
  const list = useOrderedList(initialServices, reorderService);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<VisibilityFilter>("all");
  /** Where the focus goes when the list comes back. */
  const [returnTo, setReturnTo] = useState<string | null>(null);
  const [editor, setEditor] = useState<{ service?: Service } | null>(null);
  // From here on the focus belongs to the search, also when the edited line comes back.
  const filterBy = <V,>(apply: (value: V) => void) => (value: V) => {
    setReturnTo(null);
    apply(value);
  };
  const visible = list.items.filter(
    (service) =>
      (filter === "all" || service.is_active === (filter === "active")) &&
      matchesSearch(query, service.name, service.description, service.duration_label),
  );

  const handleDelete = (service: Service) => {
    if (!window.confirm(t("content.services.confirmDelete", { name: service.name }))) return;
    list.run(() => deleteService({ id: service.id }), () => list.remove(service.id));
  };

  if (editor) {
    const { service } = editor;
    return (
      <div className="space-y-4">
        <StatusMessage status={list.status} />
        <ServiceEditor
          service={service}
          busy={list.busy}
          onClose={() => {
            list.setStatus(null);
            setReturnTo(service?.id ?? "new");
            setEditor(null);
          }}
          onSubmit={(values, onFieldErrors) => {
            const done = (saved: Service) => {
              list.put(saved);
              setReturnTo(saved.id);
              setEditor(null);
            };
            list.run(() => (service ? updateService({ id: service.id, values }) : createService(values)), done, onFieldErrors);
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <StatusMessage status={list.status} />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <SearchInput label={t("content.services.search")} value={query} onChange={filterBy(setQuery)} />
        <Select
          aria-label={t("content.services.filter")}
          value={filter}
          onChange={(event) => filterBy(setFilter)(event.target.value as VisibilityFilter)}
          className="sm:max-w-44"
        >
          <option value="all">{t("content.services.allStatuses")}</option>
          <option value="active">{t("content.services.active")}</option>
          <option value="inactive">{t("content.services.inactive")}</option>
        </Select>
        <Button className="sm:ml-auto" autoFocus={returnTo === "new"} onClick={() => setEditor({})}>
          {t("content.services.add")}
        </Button>
      </div>

      {visible.length === 0 ? (
        <EmptyState title={list.items.length > 0 ? t("content.services.noMatch") : t("content.services.empty")}>
          {list.items.length > 0 ? null : t("content.services.emptyHint")}
        </EmptyState>
      ) : (
        <OrderedTable
          id="services"
          kind="service"
          items={visible}
          allItems={list.items}
          itemName={(service) => service.name}
          primaryHeader={t("content.services.header")}
          savedId={list.savedId}
          returnToId={returnTo}
          detail={(service) =>
            service.description ? <p className="line-clamp-2 max-w-[34rem] text-small text-ink-2">{service.description}</p> : null
          }
          columns={[
            { header: t("content.services.duration"), cell: (service) => service.duration_label || "–" },
            {
              header: t("content.services.price"),
              cell: (service) => format.priceRange({ min: service.price_min, max: service.price_max, currency: service.currency }),
            },
            {
              header: t("content.services.status"),
              cell: (service) => (
                <span className="inline-flex items-center gap-2">
                  <Switch
                    checked={service.is_active}
                    onChange={() => {
                      const is_active = !service.is_active;
                      list.change({ ...service, is_active }, () => toggleService({ id: service.id, is_active }));
                    }}
                    aria-label={t("content.services.show", { name: service.name })}
                  />
                  <span className="text-ink-2">{service.is_active ? t("content.services.active") : t("content.services.inactive")}</span>
                </span>
              ),
            },
          ]}
          onMove={list.move}
          onEdit={(service) => setEditor({ service })}
          onDelete={handleDelete}
          busy={list.busy}
        />
      )}
    </div>
  );
}

type ServiceEditorProps = {
  service?: Service;
  busy: boolean;
  onSubmit: (values: ServiceFormValues, onFieldErrors: (errors: Record<string, string>) => void) => void;
  onClose: () => void;
};

function ServiceEditor({ service, busy, onSubmit, onClose }: ServiceEditorProps) {
  const { t } = useI18n();
  const defaultValues = {
    name: service?.name ?? "",
    description: service?.description ?? "",
    price_min: service?.price_min ?? null,
    price_max: service?.price_max ?? null,
    currency: service?.currency || "IDR",
    duration_label: service?.duration_label ?? "",
    is_active: service?.is_active ?? true,
  };
  const {
    register,
    handleSubmit,
    control,
    setError,
    formState: { errors, isDirty },
  } = useForm<ServiceFormInput, unknown, ServiceFormValues>({ resolver: zodResolver(serviceSchema(t)), defaultValues });
  useUnsavedChanges(isDirty && !busy);

  const close = () => {
    if (!isDirty || window.confirm(t("admin.save.leave"))) onClose();
  };

  return (
    <Form
      aria-label={service ? t("content.services.edit") : t("content.services.new")}
      onSubmit={handleSubmit((values) =>
        onSubmit(values, (fieldErrors) => applyFieldErrors(setError, Object.keys(defaultValues), fieldErrors)),
      )}
    >
      <Section layout="side" title={service ? t("content.services.edit") : t("content.services.new")}>
        <div className="grid max-w-[40rem] gap-5 sm:grid-cols-2">
          <Field label={t("content.services.name")} required error={errors.name?.message}>
            <Input autoFocus placeholder={t("content.services.nameExample")} {...register("name")} />
          </Field>
          <Field label={t("content.services.duration")} hint={t("content.services.durationHint")} error={errors.duration_label?.message}>
            <Input placeholder={t("content.services.durationExample")} {...register("duration_label")} />
          </Field>
          <Field
            label={t("content.services.description")}
            hint={t("content.services.descriptionHint")}
            error={errors.description?.message}
            className="sm:col-span-2"
          >
            <Textarea {...register("description")} />
          </Field>
          {(["price_min", "price_max"] as const).map((name) => (
            <Field key={name} label={name === "price_min" ? t("content.services.minPrice") : t("content.services.maxPrice")} error={errors[name]?.message}>
              <Controller
                name={name}
                control={control}
                render={({ field }) => (
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    step="any"
                    ref={field.ref}
                    onBlur={field.onBlur}
                    value={field.value ?? ""}
                    onChange={(event) => field.onChange(event.target.value === "" ? null : Number(event.target.value))}
                  />
                )}
              />
            </Field>
          ))}
          <Field label={t("content.services.currency")} hint={t("content.services.currencyHint")} error={errors.currency?.message}>
            <Input maxLength={3} {...register("currency")} />
          </Field>
          <Field label={t("content.services.public")} inline className="self-center" error={errors.is_active?.message}>
            <Controller
              name="is_active"
              control={control}
              render={({ field }) => (
                <Switch
                  ref={field.ref}
                  checked={field.value ?? true}
                  onBlur={field.onBlur}
                  onChange={(event) => field.onChange(event.target.checked)}
                />
              )}
            />
          </Field>
        </div>
      </Section>
      <SaveBar isNew={!service} dirty={isDirty} saving={busy} submitLabel={t("content.services.save")} onDiscard={close} discardLabel={t("admin.save.backToList")} />
    </Form>
  );
}
