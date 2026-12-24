import { revalidatePath, updateTag } from "next/cache";
import { headers } from "next/headers";
import { unstable_rethrow } from "next/navigation";

import { createFieldErrors, type ActionResult } from "./action-result";
import { isApiError } from "./api-client";
import { describeError, translateFieldErrors } from "./api-messages";
import { issuesToFieldErrors } from "./form-errors";
import { getI18n } from "./i18n/server";
import type { MessageKey, Translate } from "./i18n/translator";
import { KNOWLEDGE_TAG } from "./knowledge-tag";
import { logError } from "./log";
import { requestIdOf } from "./request-id";

import type { ZodType } from "zod";

type RunOptions = {
  /** Shown when the failure has no usable message, e.g. a network error. */
  fallback: MessageKey;
  revalidate?: string[];
  /** The change is visible on the public site or in chat answers. */
  changesKnowledge?: boolean;
  message?: MessageKey;
  /** Explains failures that need more than a translation. Null for the rest. */
  describe?: (t: Translate, error: unknown) => string | null;
};

/** Runs an API call for a Server Action and turns the outcome into an ActionResult. */
export async function runAction<T>(task: () => Promise<T>, options: RunOptions): Promise<ActionResult<T>> {
  const { t } = await getI18n();
  let data: T;
  try {
    data = await task();
  } catch (error) {
    // Redirects and "this page is dynamic" travel as exceptions meant for Next.js.
    unstable_rethrow(error);
    if (!isApiError(error)) {
      logError("action_failed", error, { request_id: requestIdOf(await headers()) });
    }
    const details = isApiError(error) ? createFieldErrors({ details: error.details }) : undefined;
    return {
      success: false,
      error: options.describe?.(t, error) ?? describeError(t, error, options.fallback),
      fieldErrors: details && translateFieldErrors(t, details),
    };
  }
  if (options.changesKnowledge) {
    updateTag(KNOWLEDGE_TAG);
  }
  options.revalidate?.forEach((path) => revalidatePath(path));
  return { success: true, data, message: options.message && t(options.message) };
}

/** Like runAction, after validating the input against a schema. */
export async function runValidatedAction<Input, T>(
  schema: (t: Translate) => ZodType<Input, unknown>,
  values: unknown,
  task: (input: Input) => Promise<T>,
  options: RunOptions,
): Promise<ActionResult<T>> {
  const { t } = await getI18n();
  const parsed = schema(t).safeParse(values);
  if (!parsed.success) {
    return { success: false, error: t("errors.checkInput"), fieldErrors: issuesToFieldErrors(parsed.error.issues) };
  }
  return runAction(() => task(parsed.data), options);
}
