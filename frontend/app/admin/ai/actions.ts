"use server";

import type { ActionResult } from "@/lib/action-result";
import { resetAISettings, testAIModel, updateAISettings } from "@/lib/admin-api";
import { describeProviderFailure } from "@/lib/ai";
import { isApiError } from "@/lib/api-client";
import { runAction, runValidatedAction } from "@/lib/server-action";
import type { AIOverview, AITestResult } from "@/lib/types/admin";
import { aiSettingsSchema, aiTestSchema, type AISettingsFormInput, type AITestInput } from "@/lib/validators";

// The embedding model decides whether personalization needs new data.
const revalidate = ["/admin/ai", "/admin/personalization"];
const INVALID = "Periksa kembali data yang diisi.";

export async function saveAISettingsAction(values: AISettingsFormInput): Promise<ActionResult<AIOverview>> {
  return runValidatedAction(aiSettingsSchema, values, INVALID, updateAISettings, {
    revalidate,
    fallback: "Pengaturan AI gagal disimpan.",
    message: "Pengaturan AI tersimpan dan langsung berlaku.",
  });
}

export async function resetAISettingsAction(): Promise<ActionResult<AIOverview>> {
  return runAction(resetAISettings, {
    revalidate,
    fallback: "Pengaturan AI gagal dikembalikan.",
    message: "Pengaturan dari server berlaku lagi.",
  });
}

export async function testAIModelAction(values: AITestInput): Promise<ActionResult<AITestResult>> {
  return runValidatedAction(aiTestSchema, values, INVALID, ({ prompt, chat }) => testAIModel(prompt, chat), {
    fallback: "Uji coba gagal.",
    describe: (error) => (isApiError(error) && error.status === 502 ? describeProviderFailure(error.details) : null),
  });
}
