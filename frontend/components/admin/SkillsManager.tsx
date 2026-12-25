"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { clsx } from "clsx";
import { zodResolver } from "@hookform/resolvers/zod";
import { Trash2 } from "lucide-react";

import type { ActionResult } from "@/lib/action-result";
import { matchesSearch } from "@/lib/search";
import { useSelection } from "@/lib/use-selection";
import type { Skill } from "@/lib/types/admin";
import { skillSchema, type SkillFormValues } from "@/lib/validators";
import { useI18n } from "@/lib/i18n/client";

import { Form } from "@/components/ui/Form";
import { BulkAction, BulkToolbar } from "./BulkToolbar";
import { OrderedTable } from "./OrderedTable";
import { Button } from "./ui/button";
import { EmptyState } from "./ui/empty-state";
import { Field } from "./ui/field";
import { Input } from "./ui/input";
import { SearchInput } from "./ui/search-input";
import { useDeletion } from "./useDeletion";
import { useOrderedList } from "./useOrderedList";

type SkillsManagerProps = {
  initialSkills: Skill[];
  createSkill: (values: SkillFormValues) => Promise<ActionResult<Skill>>;
  updateSkill: (args: { id: string; values: SkillFormValues }) => Promise<ActionResult<Skill>>;
  deleteSkill: (args: { id: string }) => Promise<ActionResult<null>>;
  reorderSkill: (args: { items: { id: string; order: number }[] }) => Promise<ActionResult<null>>;
};

export function SkillsManager({ initialSkills, createSkill, updateSkill, deleteSkill, reorderSkill }: SkillsManagerProps) {
  const { t } = useI18n();
  const list = useOrderedList(initialSkills, reorderSkill);
  const [query, setQuery] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const visible = list.items.filter((skill) => matchesSearch(query, skill.name));

  const selection = useSelection(visible.map(({ id }) => id));
  const chosen = visible.filter(({ id }) => selection.has(id));
  const deletion = useDeletion<Skill>({
    items: t("content.skills.items"),
    nameOf: (skill) => skill.name,
    question: (name) => t("content.skills.confirmDelete", { name }),
    remove: (skill) => deleteSkill({ id: skill.id }),
    onRemoved: (skill) => list.remove(skill.id),
  });
  const busy = list.busy || deletion.busy;

  return (
    <div className="space-y-6">
      {deletion.dialog}
      <BulkToolbar
        selection={selection}
        actions={
          <BulkAction label={t("admin.bulk.delete")} busy={busy} onClick={() => void deletion.ask(chosen)}>
              <Trash2 aria-hidden="true" className="h-4 w-4" />
            </BulkAction>
        }
      >
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <SearchInput label={t("content.skills.search")} value={query} onChange={setQuery} />
          <SkillForm
            id="new-skill"
            label={t("content.skills.name")}
            submitLabel={t("content.skills.submit")}
            busy={list.busy}
            onSubmit={(values, reset) =>
              list.run(() => createSkill(values), (created) => {
                list.put(created);
                reset();
              })
            }
          />
        </div>
      </BulkToolbar>
      {visible.length === 0 ? (
        <EmptyState
          title={query ? t("content.skills.noMatch") : t("content.skills.empty")}
          action={
            <Button variant="secondary" onClick={() => (query ? setQuery("") : document.querySelector<HTMLInputElement>("#new-skill input")?.focus())}>
              {query ? t("admin.showAll") : t("content.skills.write")}
            </Button>
          }
        >
          {query ? t("admin.noMatchHint") : t("content.skills.emptyHint")}
        </EmptyState>
      ) : (
        <OrderedTable
          id="skills"
          savedId={list.savedId}
          items={visible}
          allItems={list.items}
          itemName={(skill) => skill.name}
          primaryHeader={t("content.skills.header")}
          editor={(skill) =>
            editingId === skill.id ? (
              <SkillForm
                label={t("content.skills.rename", { name: skill.name })}
                hideLabel
                initialName={skill.name}
                submitLabel={t("content.skills.save")}
                busy={list.busy}
                onCancel={() => setEditingId(null)}
                onSubmit={(values) =>
                  list.run(() => updateSkill({ id: skill.id, values }), (updated) => {
                    list.put(updated);
                    setEditingId(null);
                  })
                }
              />
            ) : null
          }
          onMove={list.move}
          onEdit={(skill) => setEditingId(skill.id)}
          onDelete={(skill) => void deletion.ask([skill])}
          selection={selection}
          busy={busy}
        />
      )}
    </div>
  );
}

type SkillFormProps = {
  id?: string;
  label: string;
  hideLabel?: boolean;
  initialName?: string;
  submitLabel: string;
  busy: boolean;
  onSubmit: (values: SkillFormValues, reset: () => void) => void;
  onCancel?: () => void;
};

function SkillForm({ id, label, hideLabel = false, initialName = "", submitLabel, busy, onSubmit, onCancel }: SkillFormProps) {
  const { t } = useI18n();
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<SkillFormValues>({ resolver: zodResolver(skillSchema(t)), defaultValues: { name: initialName } });
  const input = <Input placeholder={t("content.skills.example")} {...register("name")} disabled={busy} />;

  return (
    <Form
      id={id}
      onSubmit={handleSubmit((values) => onSubmit(values, () => reset({ name: "" })))}
      className={clsx("flex flex-col gap-2 sm:flex-row sm:items-start", !hideLabel && "sm:w-96")}
    >
      {hideLabel ? (
        <div className="flex-1 space-y-1">
          <Input aria-label={label} autoFocus invalid={Boolean(errors.name)} {...register("name")} disabled={busy} />
          {errors.name ? (
            <p role="alert" className="text-fine font-semibold text-danger">
              {errors.name.message}
            </p>
          ) : null}
        </div>
      ) : (
        <Field label={label} error={errors.name?.message} className="flex-1">
          {input}
        </Field>
      )}
      <div className={hideLabel ? "flex gap-2" : "flex gap-2 sm:pt-[1.625rem]"}>
        <Button type="submit" disabled={busy}>
          {submitLabel}
        </Button>
        {onCancel ? (
          <Button variant="quiet" onClick={onCancel} disabled={busy}>
            {t("content.skills.cancel")}
          </Button>
        ) : null}
      </div>
    </Form>
  );
}
