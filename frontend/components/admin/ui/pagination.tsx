"use client";

import { useI18n } from "@/lib/i18n/client";

import { Button } from "./button";

type PaginationProps = {
  page: number;
  limit: number;
  total: number;
  onPageChange: (page: number) => void;
  disabled?: boolean;
  /** What is being paged, for the accessible name: "lead", "percakapan". */
  itemLabel: string;
};

export function Pagination({ page, limit, total, onPageChange, disabled = false, itemLabel }: PaginationProps) {
  const { t, format } = useI18n();
  if (total === 0) return null;
  const pages = Math.max(1, Math.ceil(total / limit));
  const first = (page - 1) * limit + 1;
  const last = Math.min(page * limit, total);

  return (
    <nav aria-label={t("admin.pages.label", { items: itemLabel })} className="flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-4 text-small">
      <p className="text-ink-2" aria-live="polite">
        {t("admin.pages.range", { first: format.number(first), last: format.number(last), total: format.number(total), items: itemLabel })}
      </p>
      {pages > 1 ? (
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" disabled={disabled || page <= 1} onClick={() => onPageChange(page - 1)}>
            {t("admin.pages.previous")}
          </Button>
          <span className="text-ink-2">
            {page} / {pages}
          </span>
          <Button variant="secondary" size="sm" disabled={disabled || page >= pages} onClick={() => onPageChange(page + 1)}>
            {t("admin.pages.next")}
          </Button>
        </div>
      ) : null}
    </nav>
  );
}
