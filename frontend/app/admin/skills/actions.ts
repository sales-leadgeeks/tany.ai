"use server";

import type { ActionResult } from "@/lib/action-result";
import { createSkill, deleteSkill, reorderSkills, updateSkill } from "@/lib/admin-api";
import type { MessageKey } from "@/lib/i18n/translator";
import { runAction, runValidatedAction } from "@/lib/server-action";
import type { Skill } from "@/lib/types/admin";
import { skillSchema, type SkillFormValues } from "@/lib/validators";

const fallback: MessageKey = "content.skills.saveFailed";
const options = { fallback, changesKnowledge: true, revalidate: ["/admin/skills", "/admin"] };

export async function createSkillAction(values: SkillFormValues): Promise<ActionResult<Skill>> {
  return runValidatedAction(skillSchema, values, ({ name }) => createSkill({ name }), {
    ...options,
    message: "content.skills.created",
  });
}

export async function updateSkillAction(params: { id: string; values: SkillFormValues }): Promise<ActionResult<Skill>> {
  return runValidatedAction(skillSchema, params.values, ({ name }) => updateSkill(params.id, { name }), {
    ...options,
    message: "content.skills.updated",
  });
}

export async function deleteSkillAction(params: { id: string }): Promise<ActionResult<null>> {
  return runAction(() => deleteSkill(params.id).then(() => null), { ...options, message: "content.skills.deleted" });
}

export async function reorderSkillAction(params: { items: { id: string; order: number }[] }): Promise<ActionResult<null>> {
  return runAction(() => reorderSkills(params.items).then(() => null), options);
}
