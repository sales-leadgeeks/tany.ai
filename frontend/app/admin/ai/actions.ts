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

export async function saveAISettingsAction(values: AISettingsFormInput): Promise<ActionResult<AIOverview>> {
  return runValidatedAction(aiSettingsSchema, values, updateAISettings, {
    revalidate,
    fallback: "insights.ai.saveFailed",
    message: "insights.ai.saved",
  });
}

export async function resetAISettingsAction(): Promise<ActionResult<AIOverview>> {
  return runAction(resetAISettings, {
    revalidate,
    fallback: "insights.ai.restoreFailed",
    message: "insights.ai.restored",
  });
}

export async function testAIModelAction(values: AITestInput): Promise<ActionResult<AITestResult>> {
  return runValidatedAction(aiTestSchema, values, ({ prompt, chat }) => testAIModel(prompt, chat), {
    fallback: "insights.ai.testFailed",
    describe: (t, error) => (isApiError(error) && error.status === 502 ? describeProviderFailure(t, error.details) : null),
  });
}
