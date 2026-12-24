"use client";

import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import type { ActionResult } from "@/lib/action-result";
import { formatPriceRange } from "@/lib/format";
import { applyFieldErrors } from "@/lib/form-errors";
import { matchesSearch } from "@/lib/search";
import type { Service } from "@/lib/types/admin";
import { serviceSchema, type ServiceFormInput, type ServiceFormValues } from "@/lib/validators";

import { OrderedTable } from "./OrderedTable";
import { SaveBar } from "./SaveBar";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import { EmptyState } from "./ui/empty-state";
import { Field } from "./ui/field";
import { Input } from "./ui/input";
import { SearchInput } from "./ui/search-input";
import { Select } from "./ui/select";
import { StatusMessage } from "./ui/status-message";
import { Switch } from "./ui/switch";
import { Textarea } from "./ui/textarea";
import { useOrderedList } from "./useOrderedList";
import { UNSAVED_CHANGES_MESSAGE, useUnsavedChanges } from "./useUnsavedChanges";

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
  const list = useOrderedList(initialServices, reorderService);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<VisibilityFilter>("all");
  const [editor, setEditor] = useState<{ service?: Service } | null>(null);
  const visible = list.items.filter(
    (service) =>
      (filter === "all" || service.is_active === (filter === "active")) &&
      matchesSearch(query, service.name, service.description, service.duration_label),
  );

  const handleDelete = (service: Service) => {
    if (!window.confirm(`Hapus layanan "${service.name}"?`)) return;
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
            setEditor(null);
          }}
          onSubmit={(values, onFieldErrors) => {
            const done = (saved: Service) => {
              if (service) list.replace(saved);
              else list.append(saved);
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
        <SearchInput label="Cari layanan" value={query} onChange={setQuery} />
        <Select
          aria-label="Filter status"
          value={filter}
          onChange={(event) => setFilter(event.target.value as VisibilityFilter)}
          className="sm:max-w-44"
        >
          <option value="all">Semua status</option>
          <option value="active">Aktif</option>
          <option value="inactive">Nonaktif</option>
        </Select>
        <Button className="sm:ml-auto" onClick={() => setEditor({})}>
          Tambah layanan
        </Button>
      </div>

      {visible.length === 0 ? (
        <EmptyState title={list.items.length > 0 ? "Tidak ada layanan yang cocok" : "Belum ada layanan"} />
      ) : (
        <OrderedTable
          id="services"
          items={visible}
          allItems={list.items}
          itemName={(service) => service.name}
          primaryHeader="Layanan"
          primary={(service) => (
            <div className="space-y-1">
              <p className="break-words font-semibold text-foreground">{service.name}</p>
              {service.description ? <p className="text-xs text-muted-foreground">{service.description}</p> : null}
              {service.duration_label ? <Badge>{service.duration_label}</Badge> : null}
            </div>
          )}
          columns={[
            {
              header: "Harga",
              cell: (service) => (
                <span className="text-muted-foreground">
                  {formatPriceRange({ min: service.price_min, max: service.price_max, currency: service.currency })}
                </span>
              ),
            },
            {
              header: "Status",
              cell: (service) => (
                <span className="inline-flex items-center gap-2">
                  <Switch
                    checked={service.is_active}
                    onChange={() =>
                      list.run(() => toggleService({ id: service.id, is_active: !service.is_active }), list.replace)
                    }
                    disabled={list.busy}
                    aria-label={`Tampilkan ${service.name} ke publik`}
                  />
                  <span className="text-xs text-muted-foreground">{service.is_active ? "Aktif" : "Nonaktif"}</span>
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
  } = useForm<ServiceFormInput, unknown, ServiceFormValues>({ resolver: zodResolver(serviceSchema), defaultValues });
  useUnsavedChanges(isDirty && !busy);

  const close = () => {
    if (!isDirty || window.confirm(UNSAVED_CHANGES_MESSAGE)) onClose();
  };

  return (
    <form
      noValidate
      aria-label={service ? "Edit layanan" : "Layanan baru"}
      onSubmit={handleSubmit((values) =>
        onSubmit(values, (fieldErrors) => applyFieldErrors(setError, Object.keys(defaultValues), fieldErrors)),
      )}
    >
      <Card title={service ? "Edit layanan" : "Layanan baru"}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nama" required error={errors.name?.message}>
            <Input placeholder="Contoh: Pembuatan website" {...register("name")} />
          </Field>
          <Field label="Durasi" error={errors.duration_label?.message}>
            <Input placeholder="Contoh: 3-6 minggu" {...register("duration_label")} />
          </Field>
          <Field
            label="Deskripsi"
            hint="Dipakai asisten AI untuk menjelaskan layanan ini."
            error={errors.description?.message}
            className="sm:col-span-2"
          >
            <Textarea {...register("description")} />
          </Field>
          {(["price_min", "price_max"] as const).map((name) => (
            <Field key={name} label={name === "price_min" ? "Harga minimum" : "Harga maksimum"} error={errors[name]?.message}>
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
          <Field label="Mata uang" hint="Kode tiga huruf, misalnya IDR." error={errors.currency?.message}>
            <Input maxLength={3} {...register("currency")} />
          </Field>
          <Field label="Tampilkan ke publik" inline className="self-center" error={errors.is_active?.message}>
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
      </Card>
      <SaveBar dirty={isDirty} saving={busy} submitLabel="Simpan layanan" onDiscard={close} discardLabel="Kembali ke daftar" />
    </form>
  );
}
