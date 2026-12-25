"use client";

import { type ReactNode, useEffect, useRef } from "react";
import { X } from "lucide-react";
import { clsx } from "clsx";

import { useI18n } from "@/lib/i18n/client";
import type { Selection } from "@/lib/use-selection";

import { Button } from "./ui/button";
import { Checkbox } from "./ui/checkbox";

type BulkToolbarProps = {
  selection: Selection;
  /** Icon buttons for the ticked lines. */
  actions: ReactNode;
  /** The search and filters that stand here as long as nothing is ticked. */
  children: ReactNode;
};

/**
 * The bar above a list. Ticking a line turns it into a bar of actions. Both lie in the
 * same cell, so the list below never moves. It sticks to the top, because the ticked
 * lines may be far down.
 */
export function BulkToolbar({ selection, actions, children }: BulkToolbarProps) {
  const { t } = useI18n();
  const active = selection.selected.length > 0;
  const ref = useRef<HTMLDivElement>(null);
  const wasActive = useRef(active);

  // The button that was pressed goes away with the bar. Tab goes on from the same place.
  useEffect(() => {
    const focused = document.activeElement;
    const lost = !focused || focused === document.body || focused.closest("[role=toolbar]") !== null;
    if (wasActive.current && !active && lost) ref.current?.focus({ preventScroll: true });
    wasActive.current = active;
  }, [active]);

  return (
    <div ref={ref} tabIndex={-1} className={clsx("grid rounded-control", active && "sticky top-0 z-20")}>
      <div inert={active} className={clsx("swap [grid-area:1/1]", active && "swap-out")}>
        {children}
      </div>
      <div
        inert={!active}
        role="toolbar"
        aria-label={t("admin.bulk.label")}
        className={clsx("swap swap-up flex items-center gap-1 self-start rounded-control bg-ink py-1 pr-1 pl-2 text-sheet shadow-float [grid-area:1/1]", !active && "swap-out")}
      >
        <Checkbox
          label={t("admin.bulk.selectAll")}
          checked={selection.all}
          mixed={active && !selection.all}
          onChange={selection.toggleAll}
          className="[&_.check]:border-sheet [&_.check]:outline-offset-1"
        />
        <p className="mr-auto pl-1 text-small font-semibold" aria-live="polite">
          {active ? t("admin.bulk.selected", { count: selection.selected.length }) : null}
        </p>
        {actions}
        <span aria-hidden="true" className="mx-1 h-5 w-px bg-control" />
        <BulkAction label={t("admin.bulk.clear")} onClick={selection.clear}>
          <X aria-hidden="true" className="h-4 w-4" />
        </BulkAction>
      </div>
    </div>
  );
}

type BulkActionProps = { label: string; onClick: () => void; busy?: boolean; children: ReactNode };

export function BulkAction({ label, onClick, busy = false, children }: BulkActionProps) {
  return (
    <Button
      variant="quiet"
      size="sm"
      aria-label={label}
      title={label}
      aria-disabled={busy || undefined}
      onClick={busy ? undefined : onClick}
      className="text-sheet outline-sheet hover:bg-sheet hover:text-ink"
    >
      {children}
    </Button>
  );
}
