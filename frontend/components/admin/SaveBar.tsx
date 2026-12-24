"use client";

import { Button } from "./ui/button";

type SaveBarProps = {
  dirty: boolean;
  saving: boolean;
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
  submitLabel = "Simpan perubahan",
  onDiscard,
  discardLabel = "Batalkan perubahan",
  discardNeedsChanges = false,
}: SaveBarProps) {
  return (
    <div className="sticky bottom-0 z-10 -mx-1 mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 shadow-lg">
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {saving ? "Menyimpan…" : dirty ? "Ada perubahan yang belum disimpan." : "Semua perubahan sudah tersimpan."}
      </p>
      <div className="flex gap-2">
        <Button variant="ghost" onClick={onDiscard} disabled={saving || (discardNeedsChanges && !dirty)}>
          {discardLabel}
        </Button>
        <Button type="submit" disabled={!dirty || saving}>
          {submitLabel}
        </Button>
      </div>
    </div>
  );
}
