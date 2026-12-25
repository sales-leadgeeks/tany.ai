"use client";

import { useCallback, useRef, useState, useTransition } from "react";

import type { ActionResult } from "@/lib/action-result";

import { useToast } from "./ToastProvider";
import type { Status } from "./ui/status-message";

type ReorderAction = (args: { items: { id: string; order: number }[] }) => Promise<ActionResult<null>>;

/** State shared by the pages that manage an ordered list of records. */
export function useOrderedList<T extends { id: string }>(initial: T[], reorder: ReorderAction) {
  const [items, setItems] = useState(initial);
  const toast = useToast();
  /** What the server said about the values of a form. Everything else is a toast. */
  const [status, setStatus] = useState<Status>(null);
  const [busy, startTransition] = useTransition();
  /** The line that was saved last, so the list can point at it. */
  const [savedId, setSavedId] = useState<string | null>(null);

  const running = useRef(false);

  /** Runs an action, reports the result and applies the change on success. One at a time. */
  const run = useCallback(<R,>(
    task: () => Promise<ActionResult<R>>,
    apply?: (data: R) => void,
    onFieldErrors?: (errors: Record<string, string>) => void,
  ) => {
    if (running.current) return;
    running.current = true;
    startTransition(async () => {
      setStatus(null);
      const result = await task().finally(() => {
        running.current = false;
      });
      if (result.success) {
        apply?.(result.data);
        if (result.message) toast({ type: "success", message: result.message });
      } else if (onFieldErrors) {
        setStatus({ type: "error", message: result.error });
        onFieldErrors(result.fieldErrors ?? {});
      } else {
        toast({ type: "error", message: result.error });
      }
    });
  }, [toast]);

  /** Moves an item optimistically and restores the old order if saving fails. */
  const move = useCallback(
    (id: string, targetId: string) => {
      const from = items.findIndex((item) => item.id === id);
      const to = items.findIndex((item) => item.id === targetId);
      if (busy || from < 0 || to < 0 || from === to) return;
      const next = [...items];
      next.splice(to, 0, ...next.splice(from, 1));
      setItems(next);
      startTransition(async () => {
        const result = await reorder({ items: next.map((item, order) => ({ id: item.id, order })) });
        if (!result.success) {
          setItems(items);
          toast({ type: "error", message: result.error });
        }
      });
    },
    [busy, items, reorder, toast],
  );

  const replace = useCallback((updated: T) => {
    setItems((current) => current.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)));
  }, []);
  /** Shows a changed line at once, and takes the change back if it cannot be saved. */
  const change = useCallback(
    (next: T, save: () => Promise<ActionResult<T>>) => {
      const before = items.find(({ id }) => id === next.id);
      if (running.current || !before) return;
      replace(next);
      run(async () => {
        const result = await save();
        if (!result.success) replace(before);
        return result;
      }, replace);
    },
    [items, replace, run],
  );
  /** Adds a new line or replaces an old one, and marks it. */
  const put = useCallback((saved: T) => {
    setItems((current) =>
      current.some(({ id }) => id === saved.id)
        ? current.map((item) => (item.id === saved.id ? { ...item, ...saved } : item))
        : [...current, saved],
    );
    setSavedId(saved.id);
  }, []);
  const remove = useCallback((id: string) => setItems((current) => current.filter((item) => item.id !== id)), []);

  return { items, status, setStatus, busy, run, move, change, replace, put, remove, savedId };
}
