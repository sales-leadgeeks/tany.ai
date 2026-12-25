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
import { Section } from "./ui/section";
import { useConfirm } from "./ui/confirm";
import { Field } from "./ui/field";
import { StatusMessage, Notice, type Status } from "./ui/status-message";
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
  const { confirm, dialog } = useConfirm();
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

  const handleReset = async () => {
    const yes = await confirm({
      title: t("insights.personalization.confirmDelete"),
      description: t("insights.personalization.confirmDeleteHint"),
      action: t("insights.personalization.delete"),
      danger: true,
    });
    if (!yes) return;
    startTransition(async () => {
      const result = await reset();
      setStatus(
        result.success ? { type: "success", message: t("insights.personalization.removed") } : { type: "error", message: result.error },
      );
    });
  };

  return (
    <div className="space-y-12">
      {dialog}
      <StatusMessage status={status} />
      {disabled ? (
        <div role="note">
          <Notice tone="warning">
            <p className="font-semibold">{t("insights.personalization.disabledTitle")}</p>
            <p>{rich(t("insights.personalization.disabledHint"), { code })}</p>
          </Notice>
        </div>
      ) : null}
      {summary.needsReindex && !polling ? (
        <div role="note">
          <Notice tone="warning">
            <p className="font-semibold">{t("insights.personalization.staleTitle")}</p>
            <p>{t("insights.personalization.staleHint")}</p>
          </Notice>
        </div>
      ) : null}

      <Section layout="side" title={t("insights.personalization.weightTitle")}>
        <div className="max-w-[40rem] space-y-4">
          <Field label={t("insights.personalization.weight")} hint={t("insights.personalization.weightHint")}>
            <WeightSlider value={draftPercent} onChange={setDraftPercent} disabled={disabled || busy} />
          </Field>
          <div className="flex items-center gap-4 text-small text-ink-2">
            <Button onClick={handleSaveWeight} disabled={disabled || busy || draftPercent === savedPercent}>
              {t("insights.personalization.save")}
            </Button>
            <span>{t("insights.personalization.stored", { value: savedPercent })}</span>
          </div>
        </div>
      </Section>

      <Section
        layout="side"
        title={t("insights.personalization.dataTitle")}
        description={t("insights.personalization.dataDescription")}
        actions={<Badge attention={!summary.enabled}>{summary.enabled ? t("insights.personalization.on") : t("insights.personalization.off")}</Badge>}
      >
        <div className="max-w-[40rem] space-y-6">
          <dl>
            <Row label={t("insights.personalization.count")} value={format.number(summary.count)} />
            <Row label={t("insights.personalization.updated")} value={format.dateTime(summary.lastReindexedAt, t("insights.personalization.never"))} />
            <Row label={t("insights.personalization.deleted")} value={format.dateTime(summary.lastResetAt, t("insights.personalization.never"))} />
            <Row label={t("insights.personalization.provider")} value={summary.provider ? providerLabel(t, summary.provider) : "–"} />
            <Row label={t("insights.personalization.model")} value={summary.model || "–"} />
          </dl>
          <div className="flex flex-wrap gap-3">
            <Button variant="secondary" onClick={handleReindex} disabled={disabled || busy} pending={polling}>
              {polling ? t("insights.personalization.updating") : t("insights.personalization.update")}
            </Button>
            <Button variant="danger" onClick={handleReset} disabled={disabled || busy}>
              {t("insights.personalization.delete")}
            </Button>
          </div>
        </div>
      </Section>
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
        className="h-11 flex-1 accent-ink"
      />
      <output className="q-4 w-14 text-right">{value}%</output>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 border-b border-rule py-2.5 first:pt-0">
      <dt className="text-small text-ink-2">{label}</dt>
      <dd className="text-right break-words">{value}</dd>
    </div>
  );
}
