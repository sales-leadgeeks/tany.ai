import type { ActionResult } from "@/lib/action-result";

type ActionSuccess<T> = Extract<ActionResult<T>, { success: true }>;
type ActionFailure<T> = Extract<ActionResult<T>, { success: false }>;

/** Fails the test unless the action succeeded, and narrows the result type. */
export function assertActionSuccess<T>(result: ActionResult<T>): asserts result is ActionSuccess<T> {
  if (!result.success) {
    throw new Error(`expected action to succeed, got error: ${result.error}`);
  }
}

/** Fails the test unless the action failed, and narrows the result type. */
export function assertActionFailure<T>(result: ActionResult<T>): asserts result is ActionFailure<T> {
  if (result.success) {
    throw new Error("expected action to fail, but it succeeded");
  }
}
