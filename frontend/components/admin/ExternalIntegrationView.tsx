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
import { Section } from "./ui/section";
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
  const [clears, setClears] = useState(0);
  const [status, setStatus] = useState<Status>(null);
  const [syncingSourceId, setSyncingSourceId] = useState<string | null>(null);
  const [, startTransition] = useTransition();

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

  /** The switch moves at once and goes back if the change cannot be saved. */
  const handleToggleVisibility = (item: ExternalItem, visible: boolean) => {
    const show = (value: boolean) =>
      setItems((prev) => prev.map((entry) => (entry.id === item.id ? { ...entry, visible: value } : entry)));
    show(visible);
    startTransition(async () => {
      const result = await toggleItem({ id: item.id, visible });
      if (result.success) return;
      show(!visible);
      setStatus({ type: "error", message: result.error });
    });
  };

  const syncButton = (source: ExternalSource) => (
    <Button variant="secondary" size="sm" className="self-start sm:self-center" onClick={() => handleSync(source)} disabled={syncBusy || !source.enabled} pending={syncingSourceId === source.id}>
      {syncingSourceId === source.id ? t("insights.integrations.syncing") : t("insights.integrations.sync")}
    </Button>
  );

  return (
    <div className="space-y-12">
      <StatusMessage status={status} />

      <Section title={t("insights.integrations.sources")} description={t("insights.integrations.sourcesDescription")}>
        {sources.length === 0 ? (
          <p className="text-ink-2">{t("insights.integrations.noSources")}</p>
        ) : (
          <ul>
            {sources.map((source) => (
              <li
                key={source.id}
                className="flex flex-col gap-3 border-b border-rule py-4 first:pt-0 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="font-semibold">
                    {source.name} {source.enabled ? null : <Badge attention>{t("insights.integrations.disabled")}</Badge>}
                  </p>
                  <p className="text-small break-all">{source.baseUrl}</p>
                  <p className="text-small text-ink-2">
                    {t("insights.integrations.lastSync", { date: format.dateTime(source.lastSyncedAt, t("insights.integrations.never")) })}
                  </p>
                </div>
                {syncButton(source)}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section
        title={t("insights.integrations.content")}
        description={t("insights.integrations.contentDescription")}
      >
        <div className="space-y-4" aria-busy={params.pending}>
          <ListToolbar key={clears} searchLabel={t("insights.integrations.search")} query={params.get("q")} onSearch={(q) => params.update({ q })}>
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
            <EmptyState
              title={t("insights.integrations.noMatch")}
              action={
                <Button
                  variant="secondary"
                  onClick={() => {
                    setClears(clears + 1);
                    params.update({ q: "", kind: "", visible: "" });
                  }}
                >
                  {t("admin.showAll")}
                </Button>
              }
            >
              {t("admin.noMatchHint")}
            </EmptyState>
          ) : items.length === 0 ? (
            <EmptyState title={t("insights.integrations.empty")} action={firstEnabledSource ? syncButton(firstEnabledSource) : null}>
              {t(!firstEnabledSource ? "insights.integrations.noActive" : firstEnabledSource.lastSyncedAt ? "insights.integrations.emptyHint" : "insights.integrations.neverSynced")}
            </EmptyState>
          ) : (
            <ul>
              {items.map((item) => (
                <li key={item.id} className="flex items-start justify-between gap-6 border-t border-rule py-4">
                  <div className="min-w-0 max-w-[44rem] space-y-0.5">
                    <p className="font-semibold break-words">{item.title}</p>
                    {item.summary ? <p className="line-clamp-2 text-small">{item.summary}</p> : null}
                    <p className="text-small text-ink-2">
                      {[KIND_LABELS[item.kind] ? t(KIND_LABELS[item.kind]) : item.kind, item.sourceName, item.publishedAt && format.date(item.publishedAt)]
                        .filter(Boolean)
                        .join(", ")}
                    </p>
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-block text-small break-all underline decoration-control underline-offset-4 hover:decoration-ink"
                    >
                      {item.url}
                    </a>
                  </div>
                  <span className="flex shrink-0 flex-col items-center gap-1 text-small text-ink-2 sm:flex-row sm:gap-2">
                    <Switch
                      checked={item.visible}
                      onChange={(event) => handleToggleVisibility(item, event.target.checked)}
                      aria-label={t("insights.integrations.toggle", { title: item.title })}
                    />
                    <span>{item.visible ? t("insights.integrations.visible") : t("insights.integrations.hidden")}</span>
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
      </Section>
    </div>
  );
}
