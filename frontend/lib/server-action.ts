import { revalidatePath, updateTag } from "next/cache";
import { unstable_rethrow } from "next/navigation";

import { createFieldErrors, type ActionResult } from "./action-result";
import { isApiError } from "./api-client";
import { describeError, translateFieldMessage } from "./api-messages";
import { issuesToFieldErrors } from "./form-errors";
import { KNOWLEDGE_TAG } from "./knowledge-tag";

import type { ZodType } from "zod";

type RunOptions = {
  /** Shown when the failure has no usable message, e.g. a network error. */
  fallback: string;
  revalidate?: string[];
  /** The change is visible on the public site or in chat answers. */
  changesKnowledge?: boolean;
  message?: string;
  /** Explains failures that need more than a translation. Null for the rest. */
  describe?: (error: unknown) => string | null;
};

/** Runs an API call for a Server Action and turns the outcome into an ActionResult. */
export async function runAction<T>(task: () => Promise<T>, options: RunOptions): Promise<ActionResult<T>> {
  let data: T;
  try {
    data = await task();
  } catch (error) {
    // Redirects and "this page is dynamic" travel as exceptions meant for Next.js.
    unstable_rethrow(error);
    if (!isApiError(error)) {
      console.error("server action failed", error);
    }
    const details = isApiError(error) ? createFieldErrors({ details: error.details }) : undefined;
    const fieldErrors = details
      ? Object.fromEntries(Object.entries(details).map(([field, text]) => [field, translateFieldMessage(text)]))
      : undefined;
    return { success: false, error: options.describe?.(error) ?? describeError(error, options.fallback), fieldErrors };
  }
  if (options.changesKnowledge) {
    updateTag(KNOWLEDGE_TAG);
  }
  options.revalidate?.forEach((path) => revalidatePath(path));
  return { success: true, data, message: options.message };
}

/** Like runAction, after validating the input against a schema. */
export async function runValidatedAction<Input, T>(
  schema: ZodType<Input, unknown>,
  values: unknown,
  invalidMessage: string,
  task: (input: Input) => Promise<T>,
  options: RunOptions,
): Promise<ActionResult<T>> {
  const parsed = schema.safeParse(values);
  if (!parsed.success) {
    return { success: false, error: invalidMessage, fieldErrors: issuesToFieldErrors(parsed.error.issues) };
  }
  return runAction(() => task(parsed.data), options);
}
