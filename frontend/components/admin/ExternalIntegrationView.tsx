"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import type { ActionResult } from "@/lib/action-result";
import type { BackgroundJob, Job, SyncOutcome } from "@/lib/admin-api";
import { useI18n } from "@/lib/i18n/client";
import type { MessageKey, Translate } from "@/lib/i18n/translator";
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

const KIND_LABELS: Record<string, MessageKey> = {
  project: "insights.integrations.kinds.project",
  service: "insights.integrations.kinds.service",
  post: "insights.integrations.kinds.post",
};
const JOB_ERROR_MAX_LENGTH = 160;

/** The API describes the result in English ("no changes"), so the text is built from its numbers. */
function describeSuccess(t: Translate, result: { message?: string; itemsUpserted?: number }): string {
  const count = result.itemsUpserted;
  if (count === 0 || result.message?.trim().toLowerCase() === "no changes") {
    return t("insights.integrations.unchanged");
  }
  const unread = Number(result.message?.match(/(\d+) pages could not be read/)?.[1] ?? 0);
  const details = [
    typeof count === "number" ? t("insights.integrations.updated", { count }) : null,
    unread ? t("insights.integrations.unread", { count: unread }) : null,
  ].filter(Boolean);
  return details.length ? t("insights.integrations.doneWith", { details: details.join("; ") }) : t("insights.integrations.done");
}

function describeFailure(t: Translate, error?: string): string {
  const reason = error ? translateApiMessage(t, error.trim()) : "";
  if (!reason) return t("insights.integrations.failed");
  const clipped = reason.length > JOB_ERROR_MAX_LENGTH ? `${reason.slice(0, JOB_ERROR_MAX_LENGTH).trimEnd()}…` : reason;
  return t("insights.integrations.failedWith", { reason: clipped });
}

function describeOutcome(t: Translate, outcome: JobOutcome): { status: Status; refresh: boolean } {
  switch (outcome.kind) {
    case "succeeded":
      return { status: { type: "success", message: describeSuccess(t, outcome.result) }, refresh: true };
    case "failed":
      return { status: { type: "error", message: describeFailure(t, outcome.error) }, refresh: false };
    case "gone":
      return { status: { type: "info", message: t("insights.integrations.statusGone") }, refresh: true };
    case "timeout":
      return { status: { type: "info", message: t("insights.integrations.stillRunning") }, refresh: false };
    case "unknown":
      return { status: { type: "error", message: outcome.error ?? t("insights.integrations.statusFailed") }, refresh: false };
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
  const { t, format } = useI18n();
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
    const { status: next, refresh } = describeOutcome(t, outcome);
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
        setStatus({ type: "info", message: t("insights.integrations.running") });
        following = true;
        follow(result.data.jobId);
      } else {
        // Synchronous path: the API already finished the sync.
        setStatus({ type: "success", message: describeSuccess(t, result.data) });
        router.refresh();
      }
    } catch {
      if (mountedRef.current) {
        setStatus({ type: "error", message: t("insights.integrations.syncFailed") });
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
      {syncingSourceId === source.id ? t("insights.integrations.syncing") : t("insights.integrations.sync")}
    </Button>
  );

  return (
    <div className="space-y-6">
      <StatusMessage status={status} />

      <Card title={t("insights.integrations.sources")} description={t("insights.integrations.sourcesDescription")}>
        {sources.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("insights.integrations.noSources")}</p>
        ) : (
          <ul className="divide-y divide-border">
            {sources.map((source) => (
              <li
                key={source.id}
                className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 text-sm">
                  <p className="font-medium text-foreground">
                    {source.name} {source.enabled ? null : <Badge tone="warning">{t("insights.integrations.disabled")}</Badge>}
                  </p>
                  <p className="break-all text-muted-foreground">{source.baseUrl}</p>
                  <p className="text-muted-foreground">
                    {t("insights.integrations.lastSync", { date: format.dateTime(source.lastSyncedAt, t("insights.integrations.never")) })}
                  </p>
                </div>
                {syncButton(source)}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card
        title={t("insights.integrations.content")}
        description={t("insights.integrations.contentDescription")}
      >
        <div className="space-y-4" aria-busy={params.pending}>
          <ListToolbar searchLabel={t("insights.integrations.search")} query={params.get("q")} onSearch={(q) => params.update({ q })}>
            <Select
              aria-label={t("insights.integrations.filterKind")}
              className="sm:max-w-40"
              value={params.get("kind")}
              onChange={(event) => params.update({ kind: event.target.value })}
            >
              <option value="">{t("insights.integrations.allKinds")}</option>
              {Object.entries(KIND_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {t(label)}
                </option>
              ))}
            </Select>
            <Select
              aria-label={t("insights.integrations.filterVisibility")}
              className="sm:max-w-44"
              value={params.get("visible")}
              onChange={(event) => params.update({ visible: event.target.value })}
            >
              <option value="">{t("insights.integrations.allStatuses")}</option>
              <option value="true">{t("insights.integrations.visible")}</option>
              <option value="false">{t("insights.integrations.hidden")}</option>
            </Select>
          </ListToolbar>

          {items.length === 0 && filtered ? (
            <EmptyState title={t("insights.integrations.noMatch")} />
          ) : items.length === 0 ? (
            <EmptyState title={t("insights.integrations.empty")}>
              {firstEnabledSource ? (
                <div className="space-y-3">
                  {firstEnabledSource.lastSyncedAt ? null : <p>{t("insights.integrations.neverSynced")}</p>}
                  {syncButton(firstEnabledSource)}
                </div>
              ) : (
                <p>{t("insights.integrations.noActive")}</p>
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
                      {KIND_LABELS[item.kind] ? t(KIND_LABELS[item.kind]) : item.kind} · {item.sourceName}
                      {item.publishedAt ? ` · ${format.date(item.publishedAt)}` : ""}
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
                    <span className="hidden sm:inline">{item.visible ? t("insights.integrations.visible") : t("insights.integrations.hidden")}</span>
                    <Switch
                      checked={item.visible}
                      onChange={(event) => handleToggleVisibility(item, event.target.checked)}
                      disabled={isPending && pendingId === item.id}
                      aria-label={t("insights.integrations.toggle", { title: item.title })}
                    />
                  </span>
                </li>
              ))}
            </ul>
          )}
          <Pagination
            {...initialItems}
            itemLabel={t("insights.integrations.items")}
            disabled={params.pending}
            onPageChange={(page) => params.update({ page })}
          />
        </div>
      </Card>
    </div>
  );
}
