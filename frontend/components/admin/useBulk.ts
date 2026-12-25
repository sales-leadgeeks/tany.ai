"use client";

import { useCallback, useRef, useTransition } from "react";

import type { ActionResult } from "@/lib/action-result";
import { useI18n } from "@/lib/i18n/client";

import { useToast } from "./ToastProvider";

type BulkRun<T, R> = {
  targets: T[];
  nameOf: (item: T) => string;
  task: (item: T) => Promise<ActionResult<R>>;
  apply?: (item: T, data: R) => void;
  /** Says what happened to that many. For a single line the server says it. */
  done: (count: number) => string;
};

/** Does the same to several lines, one after the other, and reports once for all of them. */
export function useBulk() {
  const { t } = useI18n();
  const toast = useToast();
  const [busy, startTransition] = useTransition();
  const running = useRef(false);

  const runMany = useCallback(
    <T, R>({ targets, nameOf, task, apply, done }: BulkRun<T, R>) => {
      if (running.current) return;
      if (targets.length === 0) {
        toast({ type: "success", message: t("admin.bulk.nothing") });
        return;
      }
      running.current = true;
      startTransition(async () => {
        const changed: string[] = [];
        const failed: string[] = [];
        let last: ActionResult<R> | null = null;
        try {
          for (const item of targets) {
            last = await task(item);
            if (last.success) {
              apply?.(item, last.data);
              changed.push(nameOf(item));
            } else {
              failed.push(`${nameOf(item)}: ${last.error}`);
            }
          }
        } finally {
          running.current = false;
        }
        if (targets.length === 1 && last) {
          toast(last.success ? { type: "success", message: last.message ?? done(1) } : { type: "error", message: last.error });
          return;
        }
        if (changed.length > 0) toast({ type: "success", message: done(changed.length), details: changed });
        if (failed.length > 0) toast({ type: "error", message: t("admin.bulk.failed", { count: failed.length }), details: failed });
      });
    },
    [t, toast],
  );

  return { busy, runMany };
}
