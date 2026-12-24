"use client";

import { useMemo, useState, useTransition } from "react";
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  verticalListSortingStrategy,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { zodResolver } from "@hookform/resolvers/zod";
import { clsx } from "clsx";
import { useForm, Controller } from "react-hook-form";
import { BadgeCheck, GripVertical, Pencil, Trash2 } from "lucide-react";

import type { ActionResult } from "@/lib/action-result";
import type { Service } from "@/lib/types/admin";
import { formatPriceRange } from "@/lib/format";
import { serviceSchema, type ServiceFormInput, type ServiceFormValues } from "@/lib/validators";

import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Switch } from "./ui/switch";
import { Textarea } from "./ui/textarea";

const emptyStatus = null as { type: "success" | "error"; message: string } | null;

type ServiceActions = {
  createService: (values: ServiceFormValues) => Promise<ActionResult<Service>>;
  updateService: (args: { id: string; values: ServiceFormValues }) => Promise<ActionResult<Service>>;
  deleteService: (args: { id: string }) => Promise<ActionResult<null>>;
  reorderService: (args: { items: { id: string; order: number }[] }) => Promise<ActionResult<null>>;
  toggleService: (args: { id: string; is_active: boolean }) => Promise<ActionResult<Service>>;
};

type ServicesManagerProps = ServiceActions & {
  initialServices: Service[];
};

export function ServicesManager({
  initialServices,
  createService,
  updateService,
  deleteService,
  reorderService,
  toggleService,
}: ServicesManagerProps) {
  const [services, setServices] = useState(initialServices);
  const [status, setStatus] = useState(emptyStatus);
  const [editor, setEditor] = useState<{ mode: "create" | "edit"; service?: Service } | null>(null);
  const [isPending, startTransition] = useTransition();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [isReordering, setIsReordering] = useState(false);

  const sensors = useSensors(useSensor(PointerSensor));
  const items = useMemo(() => services.map((service) => service.id), [services]);

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (isPending || isReordering || !over || active.id === over.id) {
      return;
    }
    const oldIndex = services.findIndex((item) => item.id === active.id);
    const newIndex = services.findIndex((item) => item.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    const previous = services;
    const reordered = arrayMove(previous, oldIndex, newIndex);
    setServices(reordered);
    setIsReordering(true);
    startTransition(async () => {
      const payload = reordered.map((service, index) => ({ id: service.id, order: index }));
      const result = await reorderService({ items: payload });
      if (!result.success) {
        setServices(previous);
        setStatus({ type: "error", message: result.error });
      }
      setIsReordering(false);
    });
  };

  const handleDelete = (id: string) => {
    if (typeof window !== "undefined" && !window.confirm("Hapus layanan ini?")) {
      return;
    }
    setPendingId(id);
    startTransition(async () => {
      const result = await deleteService({ id });
      if (result.success) {
        setServices((prev) => prev.filter((service) => service.id !== id));
        setStatus({ type: "success", message: "Layanan dihapus." });
      } else {
        setStatus({ type: "error", message: result.error });
      }
      setPendingId(null);
    });
  };

  const handleToggle = (service: Service) => {
    setPendingId(service.id);
    startTransition(async () => {
      const result = await toggleService({ id: service.id, is_active: !service.is_active });
      if (result.success) {
        setServices((prev) =>
          prev.map((item) => (item.id === service.id ? { ...item, is_active: result.data.is_active } : item)),
        );
      } else {
        setStatus({ type: "error", message: result.error });
      }
      setPendingId(null);
    });
  };

  const handleCreate = (values: ServiceFormValues) => {
    startTransition(async () => {
      const result = await createService(values);
      if (result.success) {
        setServices((prev) => [...prev, result.data]);
        setStatus({ type: "success", message: "Layanan dibuat." });
        setEditor(null);
      } else {
        setStatus({ type: "error", message: result.error });
      }
    });
  };

  const handleUpdate = (service: Service, values: ServiceFormValues) => {
    startTransition(async () => {
      const result = await updateService({ id: service.id, values });
      if (result.success) {
        setServices((prev) =>
          prev.map((item) => (item.id === service.id ? { ...item, ...result.data } : item)),
        );
        setStatus({ type: "success", message: "Layanan diperbarui." });
        setEditor(null);
      } else {
        setStatus({ type: "error", message: result.error });
      }
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-foreground">Daftar Layanan</h2>
          <p className="text-xs text-muted-foreground">
            Drag & drop untuk mengatur prioritas layanan di knowledge base.
          </p>
        </div>
        <Button type="button" onClick={() => setEditor({ mode: "create" })}>
          Tambah Layanan
        </Button>
      </div>

      {status ? (
        <p
          className={clsx(
            "rounded-md border px-3 py-2 text-sm",
            status.type === "success"
              ? "border-emerald-400/60 bg-emerald-500/10 text-emerald-300"
              : "border-rose-400/60 bg-rose-500/10 text-rose-200",
          )}
        >
          {status.message}
        </p>
      ) : null}

      <div className="overflow-hidden rounded-2xl border border-border bg-card/95 shadow-sm transition-colors supports-[backdrop-filter]:bg-card/80 supports-[backdrop-filter]:backdrop-blur">
        <DndContext
          id="services-dnd"
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
        >
          <table className="block min-w-full divide-y divide-border/60 text-sm md:table">
            <thead className="hidden bg-muted/80 md:table-header-group">
              <tr>
                <th className="px-4 py-3 text-left font-semibold text-muted-foreground">Layanan</th>
                <th className="px-4 py-3 text-left font-semibold text-muted-foreground">Harga</th>
                <th className="px-4 py-3 text-center font-semibold text-muted-foreground">Status</th>
                <th className="w-40 px-4 py-3 text-right font-semibold text-muted-foreground">Aksi</th>
              </tr>
            </thead>
            <tbody className="block md:table-row-group">
              <SortableContext items={items} strategy={verticalListSortingStrategy}>
                {services.map((service) => (
                  <ServiceRow
                    key={service.id}
                    service={service}
                    onEdit={() => setEditor({ mode: "edit", service })}
                    onDelete={() => handleDelete(service.id)}
                    onToggle={() => handleToggle(service)}
                    disabled={isPending || isReordering}
                    isPending={isPending && pendingId === service.id}
                  />
                ))}
              </SortableContext>
            </tbody>
          </table>
        </DndContext>
      </div>

      {editor ? (
        <ServiceEditor
          key={editor.service?.id ?? "create"}
          mode={editor.mode}
          service={editor.service}
          onSubmit={(values) =>
            editor.mode === "create" ? handleCreate(values) : handleUpdate(editor.service as Service, values)
          }
          onCancel={() => setEditor(null)}
          isPending={isPending}
        />
      ) : null}
    </div>
  );
}

type ServiceRowProps = {
  service: Service;
  onEdit: () => void;
  onDelete: () => void;
  onToggle: () => void;
  disabled: boolean;
  isPending: boolean;
};

function ServiceRow({ service, onEdit, onDelete, onToggle, disabled, isPending }: ServiceRowProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: service.id });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const priceRange = formatPriceRange({
    min: service.price_min,
    max: service.price_max,
    currency: service.currency,
  });

  return (
    <tr
      ref={setNodeRef}
      style={style}
      className={clsx(
        "block border-b border-border/60 last:border-b-0 md:table-row",
        isDragging ? "bg-primary/10" : "bg-transparent",
      )}
    >
      <td className="block px-4 py-3 md:table-cell md:py-4">
        <div className="flex gap-3">
          <button
            type="button"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-transparent p-1 text-muted-foreground md:min-h-0 md:min-w-0 transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            {...listeners}
            {...attributes}
            aria-label="Ubah urutan"
          >
            <GripVertical className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <p className="break-words font-semibold text-foreground">{service.name}</p>
            {service.description ? (
              <p className="mt-1 text-xs text-muted-foreground">{service.description}</p>
            ) : null}
            {service.duration_label ? (
              <p className="mt-1 inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-[11px] text-primary">
                <BadgeCheck className="h-3 w-3" /> {service.duration_label}
              </p>
            ) : null}
          </div>
        </div>
      </td>
      <td className="block px-4 py-2 text-sm text-muted-foreground md:table-cell md:py-4">
        <span className="mr-2 text-xs font-semibold md:hidden">Harga:</span>
        {priceRange}
      </td>
      <td className="block px-4 py-2 md:table-cell md:py-4 md:text-center">
        <span className="mr-2 text-xs font-semibold text-muted-foreground md:hidden">Status:</span>
        <span className="inline-flex items-center gap-2">
        <Switch
          checked={service.is_active}
          onChange={(event) => {
            event.preventDefault();
            onToggle();
          }}
          disabled={disabled || isPending}
          aria-label={`Toggle status layanan ${service.name}`}
        />
        <span className="text-xs text-muted-foreground">{service.is_active ? "Aktif" : "Nonaktif"}</span>
        </span>
      </td>
      <td className="block px-4 py-3 md:table-cell md:py-4">
        <div className="flex justify-start gap-2 md:justify-end">
          <Button type="button" variant="ghost" size="sm" onClick={onEdit} disabled={disabled} className="min-h-11 min-w-11 md:min-h-0 md:min-w-0">
            <Pencil className="h-4 w-4" />
            <span className="sr-only">Edit</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onDelete}
            disabled={disabled}
            className="min-h-11 min-w-11 text-destructive hover:text-destructive md:min-h-0 md:min-w-0"
          >
            <Trash2 className="h-4 w-4" />
            <span className="sr-only">Hapus</span>
          </Button>
        </div>
      </td>
    </tr>
  );
}

type ServiceEditorProps = {
  mode: "create" | "edit";
  service?: Service;
  onSubmit: (values: ServiceFormValues) => void;
  onCancel: () => void;
  isPending: boolean;
};

function ServiceEditor({ mode, service, onSubmit, onCancel, isPending }: ServiceEditorProps) {
  const form = useForm<ServiceFormInput, unknown, ServiceFormValues>({
    resolver: zodResolver(serviceSchema),
    defaultValues: {
      name: service?.name ?? "",
      description: service?.description ?? "",
      price_min: service?.price_min ?? null,
      price_max: service?.price_max ?? null,
      currency: service?.currency ?? "IDR",
      duration_label: service?.duration_label ?? "",
      is_active: service?.is_active ?? true,
    },
  });

  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isDirty },
  } = form;

  const submit = (values: ServiceFormValues) => {
    onSubmit(values);
  };

  return (
    <form
      onSubmit={handleSubmit(submit)}
      className="rounded-2xl border border-border bg-card/95 p-6 shadow-sm transition-colors supports-[backdrop-filter]:bg-card/80 supports-[backdrop-filter]:backdrop-blur"
    >
      <div className="flex items-center justify-between">
        <h3 className="text-base font-semibold text-foreground">
          {mode === "create" ? "Layanan baru" : "Edit layanan"}
        </h3>
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          Batal
        </Button>
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field label="Nama" error={errors.name?.message}>
          <Input
            placeholder="Contoh: Website Development"
            {...register("name")}
            invalid={Boolean(errors.name)}
          />
        </Field>
        <Field label="Durasi" error={errors.duration_label?.message}>
          <Input
            placeholder="3-6 minggu"
            {...register("duration_label")}
            invalid={Boolean(errors.duration_label)}
          />
        </Field>
        <Field label="Deskripsi" error={errors.description?.message} className="sm:col-span-2">
          <Textarea
            placeholder="Ringkasan layanan"
            {...register("description")}
            invalid={Boolean(errors.description)}
          />
        </Field>
        <Field label="Harga Minimum" error={errors.price_min?.message}>
          <Controller
            name="price_min"
            control={control}
            render={({ field }) => (
              <Input
                type="number"
                min={0}
                step="1000"
                value={field.value ?? ""}
                onChange={(event) => field.onChange(event.target.value === "" ? null : Number(event.target.value))}
              />
            )}
          />
        </Field>
        <Field label="Harga Maksimum" error={errors.price_max?.message}>
          <Controller
            name="price_max"
            control={control}
            render={({ field }) => (
              <Input
                type="number"
                min={0}
                step="1000"
                value={field.value ?? ""}
                onChange={(event) => field.onChange(event.target.value === "" ? null : Number(event.target.value))}
              />
            )}
          />
        </Field>
        <Field label="Mata Uang" error={errors.currency?.message}>
          <Input
            placeholder="IDR"
            {...register("currency")}
            invalid={Boolean(errors.currency)}
          />
        </Field>
        <Field label="Aktif" className="flex items-center gap-3" error={errors.is_active?.message}>
          <Controller
            name="is_active"
            control={control}
            render={({ field }) => (
              <Switch
                checked={field.value ?? true}
                onChange={(event) => field.onChange(event.target.checked)}
              />
            )}
          />
        </Field>
      </div>

      <div className="mt-6 flex justify-end gap-2">
        <Button type="submit" disabled={isPending || !isDirty}>
          {mode === "create" ? "Simpan layanan" : "Perbarui layanan"}
        </Button>
      </div>
    </form>
  );
}

type FieldProps = {
  label: string;
  error?: string;
  children: React.ReactNode;
  className?: string;
};

function Field({ label, error, children, className }: FieldProps) {
  return (
    <label className={clsx("space-y-2 text-sm font-medium text-foreground", className)}>
      <span>{label}</span>
      <div>{children}</div>
      {error ? (
        <span className="block text-xs font-normal text-destructive" role="alert">
          {error}
        </span>
      ) : null}
    </label>
  );
}
