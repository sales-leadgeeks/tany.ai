"use client";

import type { ReactNode } from "react";
import { Download } from "lucide-react";

import { buttonClass } from "./ui/button";
import { UrlSearchInput } from "./UrlSearchInput";

import { useI18n } from "@/lib/i18n/client";

type ListToolbarProps = {
  searchLabel: string;
  query: string;
  onSearch: (value: string) => void;
  /** Adds an export button that honours the current search. */
  exportKind?: "leads" | "chats";
  children?: ReactNode;
};

export function ListToolbar({ searchLabel, query, onSearch, exportKind, children }: ListToolbarProps) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
      <UrlSearchInput label={searchLabel} initialValue={query} onSearch={onSearch} />
      {children}
      {exportKind ? (
        // A plain link: the browser handles the download and its progress.
        <a
          href={`/api/admin/export/${exportKind}${query ? `?q=${encodeURIComponent(query)}` : ""}`}
          download
          className={buttonClass({ variant: "secondary", className: "sm:ml-auto" })}
        >
          <Download aria-hidden="true" className="h-4 w-4" /> {t("admin.exportCsv")}
        </a>
      ) : null}
    </div>
  );
}
