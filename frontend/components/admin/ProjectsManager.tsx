"use client";

import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import type { ActionResult } from "@/lib/action-result";
import { applyFieldErrors } from "@/lib/form-errors";
import { matchesSearch } from "@/lib/search";
import type { Project } from "@/lib/types/admin";
import { projectSchema, type ProjectFormInput, type ProjectFormValues } from "@/lib/validators";

import { ImageUploader } from "./ImageUploader";
import { OrderedTable } from "./OrderedTable";
import { SaveBar } from "./SaveBar";
import { StringListInput } from "./StringListInput";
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

type ProjectsManagerProps = {
  initialProjects: Project[];
  createProject: (values: ProjectFormValues) => Promise<ActionResult<Project>>;
  updateProject: (args: { id: string; values: ProjectFormValues }) => Promise<ActionResult<Project>>;
  deleteProject: (args: { id: string }) => Promise<ActionResult<null>>;
  reorderProject: (args: { items: { id: string; order: number }[] }) => Promise<ActionResult<null>>;
  featureProject: (args: { id: string; is_featured: boolean }) => Promise<ActionResult<Project>>;
};

type FeaturedFilter = "all" | "featured" | "regular";

export function ProjectsManager({
  initialProjects,
  createProject,
  updateProject,
  deleteProject,
  reorderProject,
  featureProject,
}: ProjectsManagerProps) {
  const list = useOrderedList(initialProjects, reorderProject);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FeaturedFilter>("all");
  const [editor, setEditor] = useState<{ project?: Project } | null>(null);
  const visible = list.items.filter(
    (project) =>
      (filter === "all" || project.is_featured === (filter === "featured")) &&
      matchesSearch(query, project.title, project.description, project.category, project.tech_stack),
  );

  const handleDelete = (project: Project) => {
    if (!window.confirm(`Hapus proyek "${project.title}"?`)) return;
    list.run(() => deleteProject({ id: project.id }), () => list.remove(project.id));
  };

  if (editor) {
    const { project } = editor;
    return (
      <div className="space-y-4">
        <StatusMessage status={list.status} />
        <ProjectEditor
          project={project}
          busy={list.busy}
          onClose={() => {
            list.setStatus(null);
            setEditor(null);
          }}
          onSubmit={(values, onFieldErrors) => {
            const done = (saved: Project) => {
              if (project) list.replace(saved);
              else list.append(saved);
              setEditor(null);
            };
            list.run(() => (project ? updateProject({ id: project.id, values }) : createProject(values)), done, onFieldErrors);
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <StatusMessage status={list.status} />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <SearchInput label="Cari proyek" value={query} onChange={setQuery} />
        <Select
          aria-label="Filter unggulan"
          value={filter}
          onChange={(event) => setFilter(event.target.value as FeaturedFilter)}
          className="sm:max-w-44"
        >
          <option value="all">Semua proyek</option>
          <option value="featured">Unggulan</option>
          <option value="regular">Bukan unggulan</option>
        </Select>
        <Button className="sm:ml-auto" onClick={() => setEditor({})}>
          Tambah proyek
        </Button>
      </div>

      {visible.length === 0 ? (
        <EmptyState title={list.items.length > 0 ? "Tidak ada proyek yang cocok" : "Belum ada proyek"} />
      ) : (
        <OrderedTable
          id="projects"
          items={visible}
          allItems={list.items}
          itemName={(project) => project.title}
          primaryHeader="Proyek"
          primary={(project) => (
            <div className="space-y-1">
              <p className="break-words font-semibold text-foreground">{project.title}</p>
              {project.description ? (
                <p className="line-clamp-2 text-xs text-muted-foreground">{project.description}</p>
              ) : null}
              {project.tech_stack?.length ? (
                <p className="text-xs text-muted-foreground">{project.tech_stack.join(" · ")}</p>
              ) : null}
            </div>
          )}
          columns={[
            {
              header: "Kategori",
              cell: (project) =>
                project.category ? <Badge>{project.category}</Badge> : <span className="text-muted-foreground">–</span>,
            },
            {
              header: "Unggulan",
              cell: (project) => (
                <span className="inline-flex items-center gap-2">
                  <Switch
                    checked={project.is_featured}
                    onChange={() =>
                      list.run(() => featureProject({ id: project.id, is_featured: !project.is_featured }), list.replace)
                    }
                    disabled={list.busy}
                    aria-label={`Jadikan ${project.title} unggulan`}
                  />
                  <span className="text-xs text-muted-foreground">{project.is_featured ? "Unggulan" : "Biasa"}</span>
                </span>
              ),
            },
          ]}
          onMove={list.move}
          onEdit={(project) => setEditor({ project })}
          onDelete={handleDelete}
          busy={list.busy}
        />
      )}
    </div>
  );
}

type ProjectEditorProps = {
  project?: Project;
  busy: boolean;
  onSubmit: (values: ProjectFormValues, onFieldErrors: (errors: Record<string, string>) => void) => void;
  onClose: () => void;
};

function ProjectEditor({ project, busy, onSubmit, onClose }: ProjectEditorProps) {
  const defaultValues = {
    title: project?.title ?? "",
    description: project?.description ?? "",
    tech_stack: project?.tech_stack ?? [],
    image_url: project?.image_url ?? "",
    project_url: project?.project_url ?? "",
    category: project?.category ?? "",
    duration_label: project?.duration_label ?? "",
    price_label: project?.price_label ?? "",
    budget_label: project?.budget_label ?? "",
    is_featured: project?.is_featured ?? false,
  };
  const {
    register,
    handleSubmit,
    control,
    setError,
    formState: { errors, isDirty },
  } = useForm<ProjectFormInput, unknown, ProjectFormValues>({ resolver: zodResolver(projectSchema), defaultValues });
  useUnsavedChanges(isDirty && !busy);

  const close = () => {
    if (!isDirty || window.confirm(UNSAVED_CHANGES_MESSAGE)) onClose();
  };

  return (
    <form
      noValidate
      aria-label={project ? "Edit proyek" : "Proyek baru"}
      onSubmit={handleSubmit((values) =>
        onSubmit(values, (fieldErrors) => applyFieldErrors(setError, Object.keys(defaultValues), fieldErrors)),
      )}
    >
      <Card title={project ? "Edit proyek" : "Proyek baru"}>
        <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
          <div className="space-y-4">
            <Field label="Judul" required error={errors.title?.message}>
              <Input placeholder="Contoh: Website SaaS" {...register("title")} />
            </Field>
            <Field label="Deskripsi" error={errors.description?.message}>
              <Textarea placeholder="Ringkasan singkat hasil dan dampak proyek" {...register("description")} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Kategori" error={errors.category?.message}>
                <Input placeholder="Contoh: SaaS" {...register("category")} />
              </Field>
              <Field label="Durasi" error={errors.duration_label?.message}>
                <Input placeholder="Contoh: 6 minggu" {...register("duration_label")} />
              </Field>
              <Field label="Label harga" error={errors.price_label?.message}>
                <Input placeholder="Contoh: Paket pertumbuhan" {...register("price_label")} />
              </Field>
              <Field label="Label anggaran" error={errors.budget_label?.message}>
                <Input placeholder="Contoh: IDR 150Jt" {...register("budget_label")} />
              </Field>
            </div>
            <Controller
              name="tech_stack"
              control={control}
              render={({ field }) => (
                <StringListInput
                  label="Teknologi"
                  itemLabel="Teknologi"
                  addLabel="Tambah teknologi"
                  placeholder="Contoh: Next.js"
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  errors={Array.isArray(errors.tech_stack) ? errors.tech_stack : undefined}
                  disabled={busy}
                />
              )}
            />
          </div>
          <div className="space-y-4">
            <Field label="URL proyek" error={errors.project_url?.message}>
              <Input type="url" placeholder="https://" {...register("project_url")} />
            </Field>
            <Field label="Gambar proyek" error={errors.image_url?.message}>
              <Controller
                name="image_url"
                control={control}
                render={({ field }) => (
                  <ImageUploader
                    value={field.value ?? ""}
                    onChange={(url) => field.onChange(url)}
                    onBlur={field.onBlur}
                    disabled={busy}
                  />
                )}
              />
            </Field>
            <Field label="Proyek unggulan" inline hint="Proyek unggulan tampil lebih dulu di situs." error={errors.is_featured?.message}>
              <Controller
                name="is_featured"
                control={control}
                render={({ field }) => (
                  <Switch
                    ref={field.ref}
                    checked={field.value ?? false}
                    onBlur={field.onBlur}
                    onChange={(event) => field.onChange(event.target.checked)}
                  />
                )}
              />
            </Field>
          </div>
        </div>
      </Card>
      <SaveBar dirty={isDirty} saving={busy} submitLabel="Simpan proyek" onDiscard={close} discardLabel="Kembali ke daftar" />
    </form>
  );
}
