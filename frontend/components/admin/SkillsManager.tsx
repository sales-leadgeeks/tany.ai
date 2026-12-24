"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import type { ActionResult } from "@/lib/action-result";
import { matchesSearch } from "@/lib/search";
import type { Skill } from "@/lib/types/admin";
import { skillSchema, type SkillFormValues } from "@/lib/validators";

import { OrderedTable } from "./OrderedTable";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import { EmptyState } from "./ui/empty-state";
import { Field } from "./ui/field";
import { Input } from "./ui/input";
import { SearchInput } from "./ui/search-input";
import { StatusMessage } from "./ui/status-message";
import { useOrderedList } from "./useOrderedList";

type SkillsManagerProps = {
  initialSkills: Skill[];
  createSkill: (values: SkillFormValues) => Promise<ActionResult<Skill>>;
  updateSkill: (args: { id: string; values: SkillFormValues }) => Promise<ActionResult<Skill>>;
  deleteSkill: (args: { id: string }) => Promise<ActionResult<null>>;
  reorderSkill: (args: { items: { id: string; order: number }[] }) => Promise<ActionResult<null>>;
};

export function SkillsManager({ initialSkills, createSkill, updateSkill, deleteSkill, reorderSkill }: SkillsManagerProps) {
  const list = useOrderedList(initialSkills, reorderSkill);
  const [query, setQuery] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const visible = list.items.filter((skill) => matchesSearch(query, skill.name));

  const handleDelete = (skill: Skill) => {
    if (!window.confirm(`Hapus keahlian "${skill.name}"?`)) return;
    list.run(() => deleteSkill({ id: skill.id }), () => list.remove(skill.id));
  };

  return (
    <div className="space-y-6">
      <Card title="Tambah keahlian">
        <SkillForm
          label="Nama keahlian"
          submitLabel="Tambah"
          busy={list.busy}
          onSubmit={(values, reset) =>
            list.run(() => createSkill(values), (created) => {
              list.append(created);
              reset();
            })
          }
        />
      </Card>

      <StatusMessage status={list.status} />

      <SearchInput label="Cari keahlian" value={query} onChange={setQuery} />
      {visible.length === 0 ? (
        <EmptyState title={query ? "Tidak ada keahlian yang cocok" : "Belum ada keahlian"} />
      ) : (
        <OrderedTable
          id="skills"
          items={visible}
          allItems={list.items}
          itemName={(skill) => skill.name}
          primaryHeader="Keahlian"
          primary={(skill) =>
            editingId === skill.id ? (
              <SkillForm
                label={`Nama baru untuk ${skill.name}`}
                hideLabel
                initialName={skill.name}
                submitLabel="Simpan"
                busy={list.busy}
                onCancel={() => setEditingId(null)}
                onSubmit={(values) =>
                  list.run(() => updateSkill({ id: skill.id, values }), (updated) => {
                    list.replace(updated);
                    setEditingId(null);
                  })
                }
              />
            ) : (
              <span className="break-words font-medium text-foreground">{skill.name}</span>
            )
          }
          onMove={list.move}
          onEdit={(skill) => setEditingId(skill.id)}
          onDelete={handleDelete}
          busy={list.busy}
        />
      )}
    </div>
  );
}

type SkillFormProps = {
  label: string;
  hideLabel?: boolean;
  initialName?: string;
  submitLabel: string;
  busy: boolean;
  onSubmit: (values: SkillFormValues, reset: () => void) => void;
  onCancel?: () => void;
};

function SkillForm({ label, hideLabel = false, initialName = "", submitLabel, busy, onSubmit, onCancel }: SkillFormProps) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<SkillFormValues>({ resolver: zodResolver(skillSchema), defaultValues: { name: initialName } });
  const input = <Input placeholder="Contoh: Prompt Engineering" {...register("name")} disabled={busy} />;

  return (
    <form
      noValidate
      onSubmit={handleSubmit((values) => onSubmit(values, () => reset({ name: "" })))}
      className="flex flex-col gap-2 sm:flex-row sm:items-start"
    >
      {hideLabel ? (
        <div className="flex-1 space-y-1">
          <Input aria-label={label} autoFocus invalid={Boolean(errors.name)} {...register("name")} disabled={busy} />
          {errors.name ? (
            <p role="alert" className="text-xs font-medium text-destructive">
              {errors.name.message}
            </p>
          ) : null}
        </div>
      ) : (
        <Field label={label} error={errors.name?.message} className="flex-1">
          {input}
        </Field>
      )}
      <div className={hideLabel ? "flex gap-2" : "flex gap-2 sm:pt-[26px]"}>
        <Button type="submit" disabled={busy}>
          {submitLabel}
        </Button>
        {onCancel ? (
          <Button variant="ghost" onClick={onCancel} disabled={busy}>
            Batal
          </Button>
        ) : null}
      </div>
    </form>
  );
}
