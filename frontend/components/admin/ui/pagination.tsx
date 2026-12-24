"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";

import { formatNumber } from "@/lib/format";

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
  if (total === 0) return null;
  const pages = Math.max(1, Math.ceil(total / limit));
  const first = (page - 1) * limit + 1;
  const last = Math.min(page * limit, total);

  return (
    <nav aria-label={`Halaman ${itemLabel}`} className="flex flex-wrap items-center justify-between gap-3 text-sm">
      <p className="text-muted-foreground" aria-live="polite">
        {formatNumber(first)}–{formatNumber(last)} dari {formatNumber(total)} {itemLabel}
      </p>
      {pages > 1 ? (
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" disabled={disabled || page <= 1} onClick={() => onPageChange(page - 1)}>
            <ChevronLeft aria-hidden="true" className="h-4 w-4" /> Sebelumnya
          </Button>
          <span className="text-muted-foreground">
            {page} / {pages}
          </span>
          <Button variant="secondary" size="sm" disabled={disabled || page >= pages} onClick={() => onPageChange(page + 1)}>
            Berikutnya <ChevronRight aria-hidden="true" className="h-4 w-4" />
          </Button>
        </div>
      ) : null}
    </nav>
  );
}
