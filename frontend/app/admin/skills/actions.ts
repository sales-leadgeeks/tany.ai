"use server";

import type { ActionResult } from "@/lib/action-result";
import { createSkill, deleteSkill, reorderSkills, updateSkill } from "@/lib/admin-api";
import { runAction, runValidatedAction } from "@/lib/server-action";
import type { Skill } from "@/lib/types/admin";
import { skillSchema, type SkillFormValues } from "@/lib/validators";

const options = { fallback: "Perubahan keahlian gagal disimpan.", changesKnowledge: true, revalidate: ["/admin/skills", "/admin"] };
const INVALID = "Nama keahlian belum valid.";

export async function createSkillAction(values: SkillFormValues): Promise<ActionResult<Skill>> {
  return runValidatedAction(skillSchema, values, INVALID, ({ name }) => createSkill({ name }), {
    ...options,
    message: "Keahlian ditambahkan.",
  });
}

export async function updateSkillAction(params: { id: string; values: SkillFormValues }): Promise<ActionResult<Skill>> {
  return runValidatedAction(skillSchema, params.values, INVALID, ({ name }) => updateSkill(params.id, { name }), {
    ...options,
    message: "Keahlian diperbarui.",
  });
}

export async function deleteSkillAction(params: { id: string }): Promise<ActionResult<null>> {
  return runAction(() => deleteSkill(params.id).then(() => null), { ...options, message: "Keahlian dihapus." });
}

export async function reorderSkillAction(params: { items: { id: string; order: number }[] }): Promise<ActionResult<null>> {
  return runAction(() => reorderSkills(params.items).then(() => null), options);
}
