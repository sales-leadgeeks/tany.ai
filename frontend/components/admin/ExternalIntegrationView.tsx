"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import type { ActionResult } from "@/lib/action-result";
import type { BackgroundJob, Job, SyncOutcome } from "@/lib/admin-api";
import { formatDate, formatDateTime } from "@/lib/format";
import { translateApiMessage } from "@/lib/api-messages";
import type { ExternalItem, ExternalSource, PaginatedResponse } from "@/lib/types/admin";

import { ListToolbar } from "./ListToolbar";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import { EmptyState } from "./ui/empty-state";
import { Pagination } from "./ui/pagination";
import { Select } from "./ui/select";
import { StatusMessage, type Status } from "./ui/status-message";
import { Switch } from "./ui/switch";
import { useJobPolling, type JobOutcome } from "./useJobPolling";
import { useListParams } from "./useListParams";

const KIND_LABELS: Record<string, string> = { project: "Proyek", service: "Layanan", post: "Artikel" };
const JOB_ERROR_MAX_LENGTH = 160;

function formatOutcome(outcome: SyncOutcome): string {
  const message = outcome.message?.trim() || "Sinkronisasi selesai.";
  return typeof outcome.itemsUpserted === "number" ? `${message} (${outcome.itemsUpserted} item diperbarui)` : message;
}

// Job results come from the API in English ("sync completed", "no changes"), so build Indonesian copy.
function formatJobSuccess(result: { message?: string; itemsUpserted?: number }): string {
  const count = result.itemsUpserted;
  if (count === 0 || result.message?.trim().toLowerCase() === "no changes") {
    return "Tidak ada perubahan";
  }
  const unread = result.message?.match(/(\d+) pages could not be read/)?.[1];
  const details = [
    typeof count === "number" ? `${count} item diperbarui` : null,
    unread ? `${unread} halaman tidak terbaca dan akan dicoba lagi` : null,
  ].filter(Boolean);
  return details.length ? `Sinkronisasi selesai (${details.join("; ")})` : "Sinkronisasi selesai";
}

function formatJobFailure(error?: string): string {
  const detail = error ? translateApiMessage(error.trim()) : "";
  if (!detail) return "Sinkronisasi gagal";
  const clipped =
    detail.length > JOB_ERROR_MAX_LENGTH ? `${detail.slice(0, JOB_ERROR_MAX_LENGTH).trimEnd()}…` : detail;
  return `Sinkronisasi gagal: ${clipped}`;
}

function describeOutcome(outcome: JobOutcome): { status: Status; refresh: boolean } {
  switch (outcome.kind) {
    case "succeeded":
      return { status: { type: "success", message: formatJobSuccess(outcome.result) }, refresh: true };
    case "failed":
      return { status: { type: "error", message: formatJobFailure(outcome.error) }, refresh: false };
    case "gone":
      return {
        status: { type: "info", message: "Status sinkronisasi tidak tersedia lagi. Muat ulang untuk melihat hasil." },
        refresh: true,
      };
    case "timeout":
      return {
        status: {
          type: "info",
          message:
            "Sinkronisasi masih berjalan di latar belakang. Muat ulang halaman ini beberapa saat lagi untuk melihat hasilnya.",
        },
        refresh: false,
      };
    case "unknown":
      return {
        status: { type: "error", message: outcome.error ?? "Gagal memeriksa status sinkronisasi." },
        refresh: false,
      };
  }
}

function hasJobId(data: BackgroundJob | SyncOutcome): data is BackgroundJob {
  return "jobId" in data && typeof data.jobId === "string" && data.jobId !== "";
}

type ExternalIntegrationViewProps = {
  initialSources: ExternalSource[];
  initialItems: PaginatedResponse<ExternalItem>;
  syncSource: (id: string) => Promise<ActionResult<BackgroundJob | SyncOutcome>>;
  getJobStatus: (id: string) => Promise<ActionResult<Job | null>>;
  toggleItem: (params: { id: string; visible: boolean }) => Promise<ActionResult<ExternalItem>>;
};

export function ExternalIntegrationView({
  initialSources: sources,
  initialItems,
  syncSource,
  getJobStatus,
  toggleItem,
}: ExternalIntegrationViewProps) {
  const router = useRouter();
  const params = useListParams();
  const [items, setItems] = useState(initialItems.items);
  const [prevInitialItems, setPrevInitialItems] = useState(initialItems);
  const [status, setStatus] = useState<Status>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [syncingSourceId, setSyncingSourceId] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // Resync local items when the server re-renders with fresh data.
  if (prevInitialItems !== initialItems) {
    setPrevInitialItems(initialItems);
    setItems(initialItems.items);
  }

  const { polling, follow } = useJobPolling(getJobStatus, (outcome) => {
    const { status: next, refresh } = describeOutcome(outcome);
    setSyncingSourceId(null);
    setStatus(next);
    if (refresh) router.refresh();
  });

  const startingRef = useRef(false);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const syncBusy = syncingSourceId !== null || polling;
  const firstEnabledSource = useMemo(() => sources.find((source) => source.enabled) ?? null, [sources]);
  const filtered = ["q", "kind", "visible"].some((key) => params.get(key) !== "");

  const handleSync = async (source: ExternalSource) => {
    // The ref closes the window between a click and the re-render that disables the buttons.
    if (syncBusy || startingRef.current) return;
    startingRef.current = true;
    setSyncingSourceId(source.id);
    let following = false;
    try {
      const result = await syncSource(source.id);
      if (!mountedRef.current) return;
      if (!result.success) {
        setStatus({ type: "error", message: result.error });
      } else if (hasJobId(result.data)) {
        setStatus({ type: "info", message: "Sinkronisasi berjalan…" });
        following = true;
        follow(result.data.jobId);
      } else {
        // Synchronous path: the API already finished the sync.
        setStatus({ type: "success", message: formatOutcome(result.data) });
        router.refresh();
      }
    } catch {
      if (mountedRef.current) {
        setStatus({ type: "error", message: "Gagal sinkronisasi sumber." });
      }
    } finally {
      startingRef.current = false;
      if (mountedRef.current && !following) setSyncingSourceId(null);
    }
  };

  const handleToggleVisibility = (item: ExternalItem, visible: boolean) => {
    setPendingId(item.id);
    startTransition(async () => {
      const result = await toggleItem({ id: item.id, visible });
      if (result.success) {
        setItems((prev) =>
          prev.map((entry) => (entry.id === item.id ? { ...entry, visible: result.data.visible } : entry)),
        );
      } else {
        setStatus({ type: "error", message: result.error });
      }
      setPendingId(null);
    });
  };

  const syncButton = (source: ExternalSource) => (
    <Button size="sm" onClick={() => handleSync(source)} disabled={syncBusy || !source.enabled}>
      {syncingSourceId === source.id ? "Menyinkronkan..." : "Sinkron sekarang"}
    </Button>
  );

  return (
    <div className="space-y-6">
      <StatusMessage status={status} />

      <Card title="Sumber terhubung" description="Selain tombol di bawah, sumber disinkronkan sesuai jadwal server.">
        {sources.length === 0 ? (
          <p className="text-sm text-muted-foreground">Belum ada sumber. Sumber diatur lewat konfigurasi server.</p>
        ) : (
          <ul className="divide-y divide-border">
            {sources.map((source) => (
              <li
                key={source.id}
                className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 text-sm">
                  <p className="font-medium text-foreground">
                    {source.name} {source.enabled ? null : <Badge tone="warning">Nonaktif</Badge>}
                  </p>
                  <p className="break-all text-muted-foreground">{source.baseUrl}</p>
                  <p className="text-muted-foreground">
                    Terakhir sinkron: {formatDateTime(source.lastSyncedAt, "Belum pernah")}
                  </p>
                </div>
                {syncButton(source)}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card
        title="Konten tersinkron"
        description="Sembunyikan konten yang tidak ingin dipakai asisten AI. Pilihan ini tetap berlaku setelah sinkronisasi berikutnya."
      >
        <div className="space-y-4" aria-busy={params.pending}>
          <ListToolbar searchLabel="Cari konten" query={params.get("q")} onSearch={(q) => params.update({ q })}>
            <Select
              aria-label="Filter jenis"
              className="sm:max-w-40"
              value={params.get("kind")}
              onChange={(event) => params.update({ kind: event.target.value })}
            >
              <option value="">Semua jenis</option>
              {Object.entries(KIND_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Filter visibilitas"
              className="sm:max-w-44"
              value={params.get("visible")}
              onChange={(event) => params.update({ visible: event.target.value })}
            >
              <option value="">Semua status</option>
              <option value="true">Tayang</option>
              <option value="false">Disembunyikan</option>
            </Select>
          </ListToolbar>

          {items.length === 0 && filtered ? (
            <EmptyState title="Tidak ada konten yang cocok" />
          ) : items.length === 0 ? (
            <EmptyState title="Belum ada konten. Sinkronkan sumber untuk mulai.">
              {firstEnabledSource ? (
                <div className="space-y-3">
                  {firstEnabledSource.lastSyncedAt ? null : <p>Belum pernah disinkronkan</p>}
                  {syncButton(firstEnabledSource)}
                </div>
              ) : (
                <p>Belum ada sumber aktif untuk disinkronkan.</p>
              )}
            </EmptyState>
          ) : (
            <ul className="divide-y divide-border">
              {items.map((item) => (
                <li key={item.id} className="flex items-start justify-between gap-4 py-3">
                  <div className="min-w-0 space-y-1 text-sm">
                    <p className="break-words font-medium text-foreground">{item.title}</p>
                    {item.summary ? <p className="line-clamp-2 text-muted-foreground">{item.summary}</p> : null}
                    <p className="text-xs text-muted-foreground">
                      {KIND_LABELS[item.kind] ?? item.kind} · {item.sourceName}
                      {item.publishedAt ? ` · ${formatDate(item.publishedAt)}` : ""}
                    </p>
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-block break-all text-xs font-medium text-link underline underline-offset-2"
                    >
                      {item.url}
                    </a>
                  </div>
                  <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                    <span className="hidden sm:inline">{item.visible ? "Tayang" : "Disembunyikan"}</span>
                    <Switch
                      checked={item.visible}
                      onChange={(event) => handleToggleVisibility(item, event.target.checked)}
                      disabled={isPending && pendingId === item.id}
                      aria-label={`Atur visibilitas ${item.title}`}
                    />
                  </span>
                </li>
              ))}
            </ul>
          )}
          <Pagination
            {...initialItems}
            itemLabel="konten"
            disabled={params.pending}
            onPageChange={(page) => params.update({ page })}
          />
        </div>
      </Card>
    </div>
  );
}
