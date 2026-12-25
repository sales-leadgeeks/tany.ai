"use client";

import { Button } from "./ui/button";

import { useI18n } from "@/lib/i18n/client";

type SaveBarProps = {
  dirty: boolean;
  saving: boolean;
  /** Nothing has been stored yet, so nothing can be said about it. */
  isNew?: boolean;
  submitLabel?: string;
  onDiscard: () => void;
  discardLabel?: string;
  /** Set when discarding only makes sense with changes to discard. */
  discardNeedsChanges?: boolean;
};

/** Form actions that stay in view while a long form scrolls. */
export function SaveBar({
  dirty,
  saving,
  isNew = false,
  submitLabel,
  onDiscard,
  discardLabel,
  discardNeedsChanges = false,
}: SaveBarProps) {
  const { t } = useI18n();
  return (
    <div className="sticky bottom-0 z-10 mt-10 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-ink bg-sheet py-3">
      <p className="text-small text-ink-2" aria-live="polite">
        {saving ? t("admin.save.saving") : dirty ? t("admin.save.dirty") : isNew ? null : t("admin.save.clean")}
      </p>
      <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
        <Button variant="quiet" onClick={onDiscard} disabled={saving || (discardNeedsChanges && !dirty)}>
          {discardLabel ?? t("admin.save.discard")}
        </Button>
        <Button type="submit" disabled={!dirty} pending={saving}>
          {submitLabel ?? t("admin.save.submit")}
        </Button>
      </div>
    </div>
  );
}
