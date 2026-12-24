import type { FieldPath, FieldValues, UseFormSetError } from "react-hook-form";
import type { core } from "zod";

export function issuesToFieldErrors(issues: readonly core.$ZodIssue[]): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of issues) {
    // "chat.model" for a nested field; a problem inside a list belongs to the list.
    const field = issue.path.filter((segment) => typeof segment === "string").join(".");
    if (field && !errors[field]) {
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
