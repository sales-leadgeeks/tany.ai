"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import type { ActionResult } from "@/lib/action-result";
import type { BackgroundJob, Job } from "@/lib/admin-api";
import { providerLabel } from "@/lib/ai";
import { translateApiMessage } from "@/lib/api-messages";
import { useI18n } from "@/lib/i18n/client";
import { code, rich } from "@/lib/i18n/rich";
import type { Translate } from "@/lib/i18n/translator";
import type { PersonalizationSummary } from "@/lib/types/admin";

import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import { Field } from "./ui/field";
import { StatusMessage, STATUS_TONES, type Status } from "./ui/status-message";
import { useJobPolling, type JobOutcome } from "./useJobPolling";

export type PersonalizationPanelProps = {
  summary: PersonalizationSummary;
  updateWeight: (weight: number) => Promise<ActionResult<number>>;
  reindex: () => Promise<ActionResult<BackgroundJob>>;
  reset: () => Promise<ActionResult<null>>;
  getJobStatus: (id: string) => Promise<ActionResult<Job | null>>;
};

const toPercent = (value: number) => Math.round((value ?? 0) * 100);

function describeOutcome(t: Translate, outcome: JobOutcome): Status {
  switch (outcome.kind) {
    case "succeeded":
      return { type: "success", message: t("insights.personalization.done") };
    case "failed":
      return { type: "error", message: t("insights.personalization.failed", { reason: outcome.error ? translateApiMessage(t, outcome.error) : t("insights.personalization.unknownReason") }) };
    case "timeout":
      return { type: "info", message: t("insights.personalization.stillRunning") };
    case "gone":
      return { type: "info", message: t("insights.personalization.statusGone") };
    case "unknown":
      return { type: "error", message: outcome.error ?? t("insights.personalization.statusFailed") };
  }
}

export function PersonalizationPanel({ summary, updateWeight, reindex, reset, getJobStatus }: PersonalizationPanelProps) {
  const { t, format } = useI18n();
  const router = useRouter();
  const [savedPercent, setSavedPercent] = useState(toPercent(summary.weight));
  const [draftPercent, setDraftPercent] = useState(savedPercent);
  const [status, setStatus] = useState<Status>(null);
  const [isPending, startTransition] = useTransition();
  const { polling, follow } = useJobPolling(getJobStatus, (outcome) => {
    setStatus(describeOutcome(t, outcome));
    router.refresh();
  });
  const disabled = !summary.enabled;
  const busy = isPending || polling;

  const handleSaveWeight = () => {
    startTransition(async () => {
      const result = await updateWeight(draftPercent / 100);
      if (result.success) {
        const next = toPercent(result.data);
        setSavedPercent(next);
        setDraftPercent(next);
        setStatus({ type: "success", message: t("insights.personalization.weightSaved") });
      } else {
        setDraftPercent(savedPercent);
        setStatus({ type: "error", message: result.error });
      }
    });
  };

  const handleReindex = () => {
    startTransition(async () => {
      const result = await reindex();
      if (!result.success) {
        setStatus({ type: "error", message: result.error });
        return;
      }
      setStatus({ type: "info", message: t("insights.personalization.running") });
      follow(result.data.jobId);
    });
  };

  const handleReset = () => {
    if (!window.confirm(t("insights.personalization.confirmDelete"))) return;
    startTransition(async () => {
      const result = await reset();
      setStatus(
        result.success ? { type: "success", message: t("insights.personalization.removed") } : { type: "error", message: result.error },
      );
    });
  };

  return (
    <div className="space-y-6">
      <StatusMessage status={status} />
      {disabled ? (
        <div role="note" className={`space-y-2 rounded-2xl border p-4 text-sm ${STATUS_TONES.warning}`}>
          <p className="font-semibold">{t("insights.personalization.disabledTitle")}</p>
          <p>{rich(t("insights.personalization.disabledHint"), { code })}</p>
        </div>
      ) : null}

      {summary.needsReindex && !polling ? (
        <div role="note" className={`space-y-2 rounded-2xl border p-4 text-sm ${STATUS_TONES.warning}`}>
          <p className="font-semibold">{t("insights.personalization.staleTitle")}</p>
          <p>{t("insights.personalization.staleHint")}</p>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title={t("insights.personalization.weightTitle")}>
          <Field label={t("insights.personalization.weight")} hint={t("insights.personalization.weightHint")}>
            <WeightSlider value={draftPercent} onChange={setDraftPercent} disabled={disabled || busy} />
          </Field>
          <div className="mt-4 flex items-center justify-between gap-3 text-sm text-muted-foreground">
            <span>{t("insights.personalization.stored", { value: savedPercent })}</span>
            <Button onClick={handleSaveWeight} disabled={disabled || busy || draftPercent === savedPercent}>
              {t("insights.personalization.save")}
            </Button>
          </div>
        </Card>

        <Card
          title={t("insights.personalization.dataTitle")}
          description={t("insights.personalization.dataDescription")}
          actions={<Badge tone={summary.enabled ? "success" : "warning"}>{summary.enabled ? t("insights.personalization.on") : t("insights.personalization.off")}</Badge>}
        >
          <dl className="space-y-2 text-sm">
            <Row label={t("insights.personalization.count")} value={format.number(summary.count)} />
            <Row label={t("insights.personalization.updated")} value={format.dateTime(summary.lastReindexedAt, t("insights.personalization.never"))} />
            <Row label={t("insights.personalization.deleted")} value={format.dateTime(summary.lastResetAt, t("insights.personalization.never"))} />
            <Row label={t("insights.personalization.provider")} value={summary.provider ? providerLabel(t, summary.provider) : "–"} />
            <Row label={t("insights.personalization.model")} value={summary.model || "–"} />
          </dl>
          <div className="mt-4 flex flex-wrap gap-3">
            <Button onClick={handleReindex} disabled={disabled || busy}>
              {polling ? t("insights.personalization.updating") : t("insights.personalization.update")}
            </Button>
            <Button variant="danger" onClick={handleReset} disabled={disabled || busy}>
              {t("insights.personalization.delete")}
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}

type WeightSliderProps = { value: number; onChange: (value: number) => void; disabled: boolean };

function WeightSlider({ value, onChange, disabled }: WeightSliderProps) {
  const { t } = useI18n();
  return (
    <div className="flex items-center gap-3">
      <input
        type="range"
        min={0}
        max={100}
        step={1}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        aria-label={t("insights.personalization.weight")}
        aria-valuetext={t("insights.personalization.percent", { value })}
        disabled={disabled}
        className="h-11 flex-1 accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      <output className="w-12 text-right text-sm font-semibold text-foreground">{value}%</output>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-medium text-foreground">{value}</dd>
    </div>
  );
}
