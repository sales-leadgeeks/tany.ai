"use client";

import type { ActionResult } from "@/lib/action-result";
import { useI18n } from "@/lib/i18n/client";

import { useConfirm } from "./ui/confirm";
import { useBulk } from "./useBulk";

type DeletionOptions<T> = {
  /** What the lines are, in the plural: "layanan". */
  items: string;
  nameOf: (item: T) => string;
  /** The question for a single line. */
  question: (name: string) => string;
  remove: (item: T) => Promise<ActionResult<null>>;
  onRemoved?: (item: T) => void;
};

/** Deletes one or several lines after a dialog. Render the returned dialog. */
export function useDeletion<T>({ items, nameOf, question, remove, onRemoved }: DeletionOptions<T>) {
  const { t, format } = useI18n();
  const { confirm, dialog } = useConfirm();
  const { busy, runMany } = useBulk();

  const ask = async (targets: T[]) => {
    const names = targets.map(nameOf);
    const count = targets.length;
    const yes = await confirm({
      title: count === 1 ? question(names[0]) : t("admin.bulk.confirmDelete", { count, items }),
      description: (
        <>
          {count > 1 ? <p className="mb-2 max-h-40 overflow-y-auto text-ink">{format.list(names)}</p> : null}
          <p>{t("common.cannotUndo")}</p>
        </>
      ),
      action: t("common.delete"),
      danger: true,
    });
    if (!yes) return;
    runMany({ targets, nameOf, task: remove, apply: onRemoved, done: (done) => t("admin.bulk.deleted", { count: done, items }) });
  };

  return { ask, busy, dialog };
}
