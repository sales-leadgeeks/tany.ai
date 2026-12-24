"use client";

import { Button } from "./ui/button";
import { Input } from "./ui/input";

import { useI18n } from "@/lib/i18n/client";

type StringListInputProps = {
  label: string;
  value: string[];
  onChange: (value: string[]) => void;
  onBlur?: () => void;
  itemLabel: string;
  addLabel: string;
  placeholder?: string;
  /** Validation message per index; sparse, as produced by react-hook-form. */
  errors?: ArrayLike<{ message?: string } | undefined>;
  disabled?: boolean;
};

/**
 * Edits a list of plain strings. react-hook-form's useFieldArray only supports
 * arrays of objects, so string[] fields go through a Controller and this input.
 */
export function StringListInput({
  label,
  value,
  onChange,
  onBlur,
  itemLabel,
  addLabel,
  placeholder,
  errors,
  disabled,
}: StringListInputProps) {
  const { t } = useI18n();
  const replaceAt = (index: number, next: string) =>
    onChange(value.map((item, position) => (position === index ? next : item)));

  return (
    <fieldset className="space-y-2" disabled={disabled}>
      <legend className="text-sm font-medium text-foreground">{label}</legend>
      {value.map((item, index) => (
        // Items have no identity beyond their position.
        <div key={index} className="space-y-1">
          <div className="flex items-center gap-2">
            <Input
              aria-label={t("content.list.item", { label: itemLabel, n: index + 1 })}
              placeholder={placeholder}
              value={item}
              onChange={(event) => replaceAt(index, event.target.value)}
              onBlur={onBlur}
              invalid={Boolean(errors?.[index])}
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={t("content.list.removeItem", { label: itemLabel, n: index + 1 })}
              onClick={() => onChange(value.filter((_, position) => position !== index))}
            >
              {t("content.list.remove")}
            </Button>
          </div>
          {errors?.[index]?.message ? (
            <p className="text-xs text-destructive" role="alert">
              {errors[index]?.message}
            </p>
          ) : null}
        </div>
      ))}
      <Button type="button" variant="secondary" size="sm" onClick={() => onChange([...value, ""])}>
        {addLabel}
      </Button>
    </fieldset>
  );
}
