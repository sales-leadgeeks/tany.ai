"use server";

import type { ActionResult } from "@/lib/action-result";
import { createService, deleteService, reorderServices, toggleService, updateService } from "@/lib/admin-api";
import { runAction, runValidatedAction } from "@/lib/server-action";
import type { Service } from "@/lib/types/admin";
import { serviceSchema, type ServiceFormInput } from "@/lib/validators";

const options = { fallback: "Perubahan layanan gagal disimpan.", changesKnowledge: true, revalidate: ["/admin/services", "/admin"] };
const INVALID = "Periksa data layanan.";

export async function createServiceAction(values: ServiceFormInput): Promise<ActionResult<Service>> {
  return runValidatedAction(serviceSchema, values, INVALID, createService, { ...options, message: "Layanan dibuat." });
}

export async function updateServiceAction(params: { id: string; values: ServiceFormInput }): Promise<ActionResult<Service>> {
  return runValidatedAction(serviceSchema, params.values, INVALID, (input) => updateService(params.id, input), {
    ...options,
    message: "Layanan diperbarui.",
  });
}

export async function deleteServiceAction(params: { id: string }): Promise<ActionResult<null>> {
  return runAction(() => deleteService(params.id).then(() => null), { ...options, message: "Layanan dihapus." });
}

export async function reorderServiceAction(params: { items: { id: string; order: number }[] }): Promise<ActionResult<null>> {
  return runAction(() => reorderServices(params.items).then(() => null), options);
}

export async function toggleServiceAction(params: { id: string; is_active?: boolean }): Promise<ActionResult<Service>> {
  return runAction(() => toggleService(params.id, params.is_active), options);
}
