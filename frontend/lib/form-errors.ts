import type { FieldPath, FieldValues, UseFormSetError } from "react-hook-form";
import type { core } from "zod";

export function issuesToFieldErrors(issues: readonly core.$ZodIssue[]): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of issues) {
    const field = issue.path[0];
    if (typeof field === "string" && !errors[field]) {
      errors[field] = issue.message;
    }
  }
  return errors;
}

/** Shows errors reported by the server next to the fields they belong to. */
export function applyFieldErrors<T extends FieldValues>(
  setError: UseFormSetError<T>,
  fields: readonly string[],
  fieldErrors: Record<string, string> | undefined,
): void {
  for (const [field, message] of Object.entries(fieldErrors ?? {})) {
    if (fields.includes(field)) {
      setError(field as FieldPath<T>, { type: "server", message });
    }
  }
}
