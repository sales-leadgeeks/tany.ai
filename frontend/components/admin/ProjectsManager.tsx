"use client";

import { startTransition, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Star, StarOff, Trash2 } from "lucide-react";

import type { ActionResult } from "@/lib/action-result";
import { applyFieldErrors } from "@/lib/form-errors";
import { matchesSearch } from "@/lib/search";
import { useSelection } from "@/lib/use-selection";
import type { Project } from "@/lib/types/admin";
import { projectSchema, type ProjectFormInput, type ProjectFormValues } from "@/lib/validators";
import { useI18n } from "@/lib/i18n/client";

import { Form } from "@/components/ui/Form";
import { ImageUploader } from "./ImageUploader";
import { BulkAction, BulkToolbar } from "./BulkToolbar";
import { OrderedTable } from "./OrderedTable";
import { SaveBar } from "./SaveBar";
import { StringListInput } from "./StringListInput";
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
  const { t } = useI18n();
  const list = useOrderedList(initialProjects, reorderProject);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FeaturedFilter>("all");
  /** Where the focus goes when the list comes back. */
  const [returnTo, setReturnTo] = useState<string | null>(null);
  const [editor, setEditor] = useState<{ project?: Project } | null>(null);
  // In a transition, so that the name moves between the row and the form.
  const open = (next: { project?: Project }) => startTransition(() => setEditor(next));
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
    (project) =>
      (filter === "all" || project.is_featured === (filter === "featured")) &&
      matchesSearch(query, project.title, project.description, project.category, project.tech_stack),
  );

  const selection = useSelection(visible.map(({ id }) => id));
  const chosen = visible.filter(({ id }) => selection.has(id));
  const deletion = useDeletion<Project>({
    items: t("content.projects.items"),
    nameOf: (project) => project.title,
    question: (name) => t("content.projects.confirmDelete", { name }),
    remove: (project) => deleteProject({ id: project.id }),
    onRemoved: (project) => list.remove(project.id),
  });
  const bulk = useBulk();
  const setMany = (is_featured: boolean) =>
    bulk.runMany({
      targets: chosen.filter((project) => project.is_featured !== is_featured),
      nameOf: (project) => project.title,
      task: (project) => featureProject({ id: project.id, is_featured }),
      apply: (_, saved) => list.replace(saved),
      done: (count) => t("admin.bulk.changed", { count, items: t("content.projects.items") }),
    });
  const busy = list.busy || bulk.busy || deletion.busy;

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
            backToList(project?.id ?? "new");
          }}
          onSubmit={(values, onFieldErrors) => {
            const done = (saved: Project) => {
              list.put(saved);
              backToList(saved.id);
            };
            list.run(() => (project ? updateProject({ id: project.id, values }) : createProject(values)), done, onFieldErrors);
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
            <BulkAction label={t("content.projects.featureSelected")} busy={busy} onClick={() => setMany(true)}>
              <Star aria-hidden="true" className="h-4 w-4" />
            </BulkAction>
            <BulkAction label={t("content.projects.unfeatureSelected")} busy={busy} onClick={() => setMany(false)}>
              <StarOff aria-hidden="true" className="h-4 w-4" />
            </BulkAction>
            <BulkAction label={t("admin.bulk.delete")} busy={busy} onClick={() => void deletion.ask(chosen)}>
              <Trash2 aria-hidden="true" className="h-4 w-4" />
            </BulkAction>
          </>
        }
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <SearchInput label={t("content.projects.search")} value={query} onChange={filterBy(setQuery)} />
          <Select
            aria-label={t("content.projects.filter")}
            value={filter}
            onChange={(event) => filterBy(setFilter)(event.target.value as FeaturedFilter)}
            className="sm:max-w-44"
          >
            <option value="all">{t("content.projects.all")}</option>
            <option value="featured">{t("content.projects.featured")}</option>
            <option value="regular">{t("content.projects.notFeatured")}</option>
          </Select>
          <Button className="sm:ml-auto" autoFocus={returnTo === "new"} onClick={() => open({})}>
            {t("content.projects.add")}
          </Button>
        </div>
      </BulkToolbar>

      {visible.length === 0 ? (
        list.items.length > 0 ? (
          <EmptyState
            title={t("content.projects.noMatch")}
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
          <EmptyState title={t("content.projects.empty")} action={<Button variant="secondary" onClick={() => open({})}>{t("content.projects.add")}</Button>}>
            {t("content.projects.emptyHint")}
          </EmptyState>
        )
      ) : (
        <OrderedTable
          id="projects"
          items={visible}
          allItems={list.items}
          itemName={(project) => project.title}
          primaryHeader={t("content.projects.header")}
          savedId={list.savedId}
          returnToId={returnTo}
          detail={(project) => (
            <div className="max-w-[34rem] text-small text-ink-2">
              {project.description ? <p className="line-clamp-2">{project.description}</p> : null}
              {project.tech_stack?.length ? <p>{project.tech_stack.join(", ")}</p> : null}
            </div>
          )}
          columns={[
            {
              header: t("content.projects.category"),
              cell: (project) => project.category || "–",
            },
            {
              header: t("content.projects.featured"),
              cell: (project) => (
                <span className="inline-flex items-center gap-2">
                  <Switch
                    checked={project.is_featured}
                    onChange={() => {
                      const is_featured = !project.is_featured;
                      list.change({ ...project, is_featured }, () => featureProject({ id: project.id, is_featured }));
                    }}
                    aria-label={t("content.projects.feature", { name: project.title })}
                  />
                  <span className="text-ink-2">{project.is_featured ? t("content.projects.featured") : t("content.projects.regular")}</span>
                </span>
              ),
            },
          ]}
          onMove={list.move}
          onEdit={(project) => open({ project })}
          onDelete={(project) => void deletion.ask([project])}
          selection={selection}
          busy={busy}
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
  const { t } = useI18n();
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
  } = useForm<ProjectFormInput, unknown, ProjectFormValues>({ resolver: zodResolver(projectSchema(t)), defaultValues });
  const [title, project_url, image_url, category, duration_label, price_label, budget_label, tech_stack] = useWatch({
    control,
    name: ["title", "project_url", "image_url", "category", "duration_label", "price_label", "budget_label", "tech_stack"],
  });
  const leave = useUnsavedChanges(isDirty && !busy);

  const close = async () => {
    if (!isDirty || (await leave.confirmLeave())) onClose();
  };

  return (
    <Form
      aria-label={project ? t("content.projects.edit") : t("content.projects.new")}
      onSubmit={handleSubmit((values) =>
        onSubmit(values, (fieldErrors) => applyFieldErrors(setError, Object.keys(defaultValues), fieldErrors)),
      )}
    >
      {leave.dialog}
      <h2 className="q-3 mb-8 break-words">
        {project ? (
          <Morph name={`projects-${project.id}`}>
            <span className="inline-block">{project.title}</span>
          </Morph>
        ) : (
          t("content.projects.new")
        )}
      </h2>
      <Steps>
        <Step title={t("content.projects.stepWork")} done={title.trim().length > 1}>
          <div className="max-w-[40rem] space-y-5">
            <Field label={t("content.projects.title")} required error={errors.title?.message}>
              <Input autoFocus placeholder={t("content.projects.titleExample")} {...register("title")} />
            </Field>
            <Field label={t("content.projects.description")} error={errors.description?.message}>
              <Textarea placeholder={t("content.projects.descriptionExample")} {...register("description")} />
            </Field>
            <Field label={t("content.projects.isFeatured")} inline hint={t("content.projects.featuredHint")} error={errors.is_featured?.message}>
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
        </Step>
        <Step title={t("content.projects.stepProof")} done={Boolean(project_url || image_url)}>
          <div className="max-w-[40rem] space-y-5">
            <Field label={t("content.projects.url")} error={errors.project_url?.message}>
              <Input type="url" placeholder="https://" {...register("project_url")} />
            </Field>
            <Field label={t("content.projects.image")} error={errors.image_url?.message}>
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
          </div>
        </Step>
        <Step
          title={t("content.projects.facts")}
          description={t("content.projects.factsHint")}
          done={Boolean(category || duration_label || price_label || budget_label || tech_stack?.length)}
        >
          <div className="max-w-[40rem] space-y-5">
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label={t("content.projects.category")} error={errors.category?.message}>
                <Input placeholder={t("content.projects.categoryExample")} {...register("category")} />
              </Field>
              <Field label={t("content.projects.duration")} error={errors.duration_label?.message}>
                <Input placeholder={t("content.projects.durationExample")} {...register("duration_label")} />
              </Field>
              <Field label={t("content.projects.price")} error={errors.price_label?.message}>
                <Input placeholder={t("content.projects.priceExample")} {...register("price_label")} />
              </Field>
              <Field label={t("content.projects.budget")} error={errors.budget_label?.message}>
                <Input placeholder={t("content.projects.budgetExample")} {...register("budget_label")} />
              </Field>
            </div>
            <Controller
              name="tech_stack"
              control={control}
              render={({ field }) => (
                <StringListInput
                  label={t("content.projects.technology")}
                  itemLabel={t("content.projects.technology")}
                  addLabel={t("content.projects.addTechnology")}
                  placeholder={t("content.projects.technologyExample")}
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  errors={Array.isArray(errors.tech_stack) ? errors.tech_stack : undefined}
                  disabled={busy}
                />
              )}
            />
          </div>
        </Step>
      </Steps>
      <SaveBar isNew={!project} dirty={isDirty} saving={busy} submitLabel={t("content.projects.save")} onDiscard={close} discardLabel={t("admin.save.backToList")} />
    </Form>
  );
}
