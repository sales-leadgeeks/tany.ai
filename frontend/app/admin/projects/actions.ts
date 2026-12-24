"use server";

import type { ActionResult } from "@/lib/action-result";
import { createProject, deleteProject, featureProject, reorderProjects, updateProject } from "@/lib/admin-api";
import { runAction, runValidatedAction } from "@/lib/server-action";
import type { Project } from "@/lib/types/admin";
import { projectSchema, type ProjectFormInput } from "@/lib/validators";

const options = { fallback: "Perubahan proyek gagal disimpan.", changesKnowledge: true, revalidate: ["/admin/projects", "/admin"] };
const INVALID = "Periksa data proyek.";

export async function createProjectAction(values: ProjectFormInput): Promise<ActionResult<Project>> {
  return runValidatedAction(projectSchema, values, INVALID, createProject, { ...options, message: "Proyek dibuat." });
}

export async function updateProjectAction(params: { id: string; values: ProjectFormInput }): Promise<ActionResult<Project>> {
  return runValidatedAction(projectSchema, params.values, INVALID, (input) => updateProject(params.id, input), {
    ...options,
    message: "Proyek diperbarui.",
  });
}

export async function deleteProjectAction(params: { id: string }): Promise<ActionResult<null>> {
  return runAction(() => deleteProject(params.id).then(() => null), { ...options, message: "Proyek dihapus." });
}

export async function reorderProjectAction(params: { items: { id: string; order: number }[] }): Promise<ActionResult<null>> {
  return runAction(() => reorderProjects(params.items).then(() => null), options);
}

export async function featureProjectAction(params: { id: string; is_featured: boolean }): Promise<ActionResult<Project>> {
  return runAction(() => featureProject(params.id, params.is_featured), options);
}
