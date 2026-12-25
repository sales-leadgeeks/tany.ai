"use client";

import { startTransition, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, Trash2 } from "lucide-react";

import type { ActionResult } from "@/lib/action-result";
import { useI18n } from "@/lib/i18n/client";
import { applyFieldErrors } from "@/lib/form-errors";
import { matchesSearch } from "@/lib/search";
import { useSelection } from "@/lib/use-selection";
import type { Service } from "@/lib/types/admin";
import { serviceSchema, type ServiceFormInput, type ServiceFormValues } from "@/lib/validators";

import { Form } from "@/components/ui/Form";
import { BulkAction, BulkToolbar } from "./BulkToolbar";
import { OrderedTable } from "./OrderedTable";
import { SaveBar } from "./SaveBar";
import { Button } from "./ui/button";
import { EmptyState } from "./ui/empty-state";
import { Field } from "./ui/field";
import { Input } from "./ui/input";
import { Morph } from "./ui/morph";
import { SearchInput } from "./ui/search-input";
import { Select } from "./ui/select";
import { StatusMessage } from "./ui/status-message";
import { Step, Steps } from "./ui/steps";
import { Switch } from "./ui/switch";
import { Textarea } from "./ui/textarea";
import { useBulk } from "./useBulk";
import { useDeletion } from "./useDeletion";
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
  // In a transition, so that the name moves between the row and the form.
  const open = (next: { service?: Service }) => startTransition(() => setEditor(next));
  const backToList = (focus: string) =>
    startTransition(() => {
      setReturnTo(focus);
      setEditor(null);
    });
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

  const selection = useSelection(visible.map(({ id }) => id));
  const chosen = visible.filter(({ id }) => selection.has(id));
  const deletion = useDeletion<Service>({
    items: t("content.services.items"),
    nameOf: (service) => service.name,
    question: (name) => t("content.services.confirmDelete", { name }),
    remove: (service) => deleteService({ id: service.id }),
    onRemoved: (service) => list.remove(service.id),
  });
  const bulk = useBulk();
  const setMany = (is_active: boolean) =>
    bulk.runMany({
      targets: chosen.filter((service) => service.is_active !== is_active),
      nameOf: (service) => service.name,
      task: (service) => toggleService({ id: service.id, is_active }),
      apply: (_, saved) => list.replace(saved),
      done: (count) => t("admin.bulk.changed", { count, items: t("content.services.items") }),
    });
  const busy = list.busy || bulk.busy || deletion.busy;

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
            backToList(service?.id ?? "new");
          }}
          onSubmit={(values, onFieldErrors) => {
            const done = (saved: Service) => {
              list.put(saved);
              backToList(saved.id);
            };
            list.run(() => (service ? updateService({ id: service.id, values }) : createService(values)), done, onFieldErrors);
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {deletion.dialog}
      <BulkToolbar
        selection={selection}
        actions={
          <>
            <BulkAction label={t("content.services.showSelected")} busy={busy} onClick={() => setMany(true)}>
              <Eye aria-hidden="true" className="h-4 w-4" />
            </BulkAction>
            <BulkAction label={t("content.services.hideSelected")} busy={busy} onClick={() => setMany(false)}>
              <EyeOff aria-hidden="true" className="h-4 w-4" />
            </BulkAction>
            <BulkAction label={t("admin.bulk.delete")} busy={busy} onClick={() => void deletion.ask(chosen)}>
              <Trash2 aria-hidden="true" className="h-4 w-4" />
            </BulkAction>
          </>
        }
      >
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
          <Button className="sm:ml-auto" autoFocus={returnTo === "new"} onClick={() => open({})}>
            {t("content.services.add")}
          </Button>
        </div>
      </BulkToolbar>

      {visible.length === 0 ? (
        list.items.length > 0 ? (
          <EmptyState
            title={t("content.services.noMatch")}
            action={
              <Button
                variant="secondary"
                onClick={() => {
                  setQuery("");
                  setFilter("all");
                }}
              >
                {t("admin.showAll")}
              </Button>
            }
          >
            {t("admin.noMatchHint")}
          </EmptyState>
        ) : (
          <EmptyState title={t("content.services.empty")} action={<Button variant="secondary" onClick={() => open({})}>{t("content.services.add")}</Button>}>
            {t("content.services.emptyHint")}
          </EmptyState>
        )
      ) : (
        <OrderedTable
          id="services"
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
          onEdit={(service) => open({ service })}
          onDelete={(service) => void deletion.ask([service])}
          selection={selection}
          busy={busy}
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
  const [name, price_min, price_max, duration_label, is_active] = useWatch({
    control,
    name: ["name", "price_min", "price_max", "duration_label", "is_active"],
  });
  const leave = useUnsavedChanges(isDirty && !busy);

  const close = async () => {
    if (!isDirty || (await leave.confirmLeave())) onClose();
  };

  return (
    <Form
      aria-label={service ? t("content.services.edit") : t("content.services.new")}
      onSubmit={handleSubmit((values) =>
        onSubmit(values, (fieldErrors) => applyFieldErrors(setError, Object.keys(defaultValues), fieldErrors)),
      )}
    >
      {leave.dialog}
      <h2 className="q-3 mb-8 break-words">
        {service ? (
          <Morph name={`services-${service.id}`}>
            <span className="inline-block">{service.name}</span>
          </Morph>
        ) : (
          t("content.services.new")
        )}
      </h2>
      <Steps>
        <Step title={t("content.services.stepOffer")} done={name.trim().length > 1}>
          <div className="max-w-[40rem] space-y-5">
            <Field label={t("content.services.name")} required error={errors.name?.message}>
              <Input autoFocus placeholder={t("content.services.nameExample")} {...register("name")} />
            </Field>
            <Field label={t("content.services.description")} hint={t("content.services.descriptionHint")} error={errors.description?.message}>
              <Textarea {...register("description")} />
            </Field>
          </div>
        </Step>
        <Step title={t("content.services.stepPrice")} done={(price_min ?? price_max ?? null) !== null && Boolean(duration_label?.trim())}>
          <div className="grid max-w-[40rem] gap-5 sm:grid-cols-2">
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
            <Field label={t("content.services.duration")} hint={t("content.services.durationHint")} error={errors.duration_label?.message}>
              <Input placeholder={t("content.services.durationExample")} {...register("duration_label")} />
            </Field>
          </div>
        </Step>
        <Step title={t("content.services.stepPublic")} done={Boolean(is_active)}>
          <Field label={t("content.services.public")} inline error={errors.is_active?.message}>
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
        </Step>
      </Steps>
      <SaveBar isNew={!service} dirty={isDirty} saving={busy} submitLabel={t("content.services.save")} onDiscard={close} discardLabel={t("admin.save.backToList")} />
    </Form>
  );
}
