"use server";

import type { ActionResult } from "@/lib/action-result";
import { createService, deleteService, reorderServices, toggleService, updateService } from "@/lib/admin-api";
import type { MessageKey } from "@/lib/i18n/translator";
import { runAction, runValidatedAction } from "@/lib/server-action";
import type { Service } from "@/lib/types/admin";
import { serviceSchema, type ServiceFormInput } from "@/lib/validators";

const fallback: MessageKey = "content.services.saveFailed";
const options = { fallback, changesKnowledge: true, revalidate: ["/admin/services", "/admin"] };

export async function createServiceAction(values: ServiceFormInput): Promise<ActionResult<Service>> {
  return runValidatedAction(serviceSchema, values, createService, { ...options, message: "content.services.created" });
}

export async function updateServiceAction(params: { id: string; values: ServiceFormInput }): Promise<ActionResult<Service>> {
  return runValidatedAction(serviceSchema, params.values, (input) => updateService(params.id, input), {
    ...options,
    message: "content.services.updated",
  });
}

export async function deleteServiceAction(params: { id: string }): Promise<ActionResult<null>> {
  return runAction(() => deleteService(params.id).then(() => null), { ...options, message: "content.services.deleted" });
}

export async function reorderServiceAction(params: { items: { id: string; order: number }[] }): Promise<ActionResult<null>> {
  return runAction(() => reorderServices(params.items).then(() => null), options);
}

export async function toggleServiceAction(params: { id: string; is_active?: boolean }): Promise<ActionResult<Service>> {
  return runAction(() => toggleService(params.id, params.is_active), options);
}
