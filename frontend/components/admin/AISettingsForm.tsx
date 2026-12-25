"use client";

import { useState, useTransition } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { clsx } from "clsx";

import type { ActionResult } from "@/lib/action-result";
import { describeProviderFailure, EFFORT_LABELS, providerLabel, temperatureHint } from "@/lib/ai";
import { applyFieldErrors } from "@/lib/form-errors";
import { useI18n } from "@/lib/i18n/client";
import { rich } from "@/lib/i18n/rich";
import type { AIOverview, AIProviderInfo, AITestResult } from "@/lib/types/admin";
import { AI_MAX_TOKENS, aiSettingsSchema, type AISettingsFormInput, type AISettingsFormValues, type AITestInput } from "@/lib/validators";

import { Form } from "@/components/ui/Form";
import { SaveBar } from "./SaveBar";
import { Button } from "./ui/button";
import { Section } from "./ui/section";
import { useConfirm } from "./ui/confirm";
import { Field } from "./ui/field";
import { Input } from "./ui/input";
import { Select } from "./ui/select";
import { Notice, StatusMessage, type Status } from "./ui/status-message";
import { Switch } from "./ui/switch";
import { Textarea } from "./ui/textarea";
import { useUnsavedChanges } from "./useUnsavedChanges";

type AISettingsFormProps = {
  overview: AIOverview;
  save: (values: AISettingsFormInput) => Promise<ActionResult<AIOverview>>;
  resetToDefaults: () => Promise<ActionResult<AIOverview>>;
  test: (values: AITestInput) => Promise<ActionResult<AITestResult>>;
};

const FIELDS = [
  "chat.provider",
  "chat.model",
  "chat.fallbacks",
  "chat.temperature",
  "chat.maxTokens",
  "chat.effort",
  "embeddings.provider",
  "embeddings.model",
];

export function AISettingsForm({ overview: initial, save, resetToDefaults, test }: AISettingsFormProps) {
  const { t, format } = useI18n();
  const [overview, setOverview] = useState(initial);
  const [status, setStatus] = useState<Status>(null);
  const [saving, startSaving] = useTransition();
  const {
    register,
    handleSubmit,
    control,
    reset,
    setValue,
    getValues,
    trigger,
    setError,
    formState: { errors, isDirty },
  } = useForm<AISettingsFormInput, unknown, AISettingsFormValues>({
    resolver: zodResolver(aiSettingsSchema(t)),
    defaultValues: overview.settings,
  });
  const chatProvider = useWatch({ control, name: "chat.provider" });
  const embeddingModel = useWatch({ control, name: "embeddings" });
  const leave = useUnsavedChanges(isDirty && !saving);
  const { confirm, dialog } = useConfirm();

  const { providers } = overview;
  const backups = providers.filter(
    (provider) => provider.configured && provider.chatModel && provider.name !== chatProvider && provider.name !== "mock",
  );
  const embeddingChanged =
    embeddingModel.provider !== overview.settings.embeddings.provider || embeddingModel.model !== overview.settings.embeddings.model;

  const apply = (result: ActionResult<AIOverview>) => {
    if (result.success) {
      setOverview(result.data);
      reset(result.data.settings);
      setStatus({ type: "success", message: result.message ?? t("insights.ai.saved") });
    } else {
      setStatus({ type: "error", message: result.error });
      applyFieldErrors(setError, FIELDS, result.fieldErrors);
    }
  };

  const submit = () => {
    setStatus(null);
    // The action validates again, so it gets the values as entered.
    startSaving(async () => apply(await save(getValues())));
  };

  const restoreServerSettings = async () => {
    const yes = await confirm({ title: t("insights.ai.confirmRestore"), description: t("common.cannotUndo"), action: t("insights.ai.restore") });
    if (!yes) return;
    setStatus(null);
    startSaving(async () => apply(await resetToDefaults()));
  };

  const defaultModel = (name: string, kind: "chatModel" | "embeddingModel") =>
    providers.find((provider) => provider.name === name)?.[kind] ?? "";

  // Each provider has its own models, and it cannot stand in for itself.
  const chooseChatProvider = (name: string) => {
    setValue("chat.model", defaultModel(name, "chatModel"), { shouldDirty: true, shouldValidate: true });
    setValue("chat.fallbacks", getValues("chat.fallbacks").filter((backup) => backup !== name), { shouldDirty: true });
  };

  const runTest = async (prompt: string): Promise<ActionResult<AITestResult> | null> => {
    if (!(await trigger("chat"))) return null;
    return test({ prompt, chat: getValues("chat") });
  };

  return (
    <Form onSubmit={handleSubmit(submit)}>
      {leave.dialog}
      {dialog}
      <StatusMessage status={status} className="mb-4" />
      <div className="space-y-12">
        <Section
          layout="side"
          title={t("insights.ai.chatTitle")}
          description={
            overview.updatedAt
              ? t("insights.ai.savedAt", { date: format.dateTime(overview.updatedAt) })
              : t("insights.ai.fromServer")
          }
          actions={
            overview.updatedAt ? (
              <Button variant="secondary" size="sm" onClick={restoreServerSettings} disabled={saving}>
                {t("insights.ai.restore")}
              </Button>
            ) : null
          }
        >
          <div className="grid max-w-[40rem] gap-5 sm:grid-cols-2">
            <Field label={t("insights.ai.provider")} required error={errors.chat?.provider?.message}>
              <ProviderSelect
                providers={providers.filter((provider) => provider.chatModel)}
                {...register("chat.provider", { onChange: (event) => chooseChatProvider(event.target.value) })}
              />
            </Field>
            <Field label={t("insights.ai.model")} required error={errors.chat?.model?.message}>
              <Input spellCheck={false} autoComplete="off" {...register("chat.model")} />
            </Field>
            <Field
              label={t("insights.ai.maxTokens")}
              required
              hint={t("insights.ai.maxTokensHint")}
              error={errors.chat?.maxTokens?.message}
            >
              <Input type="number" inputMode="numeric" step={1} min={AI_MAX_TOKENS.min} max={AI_MAX_TOKENS.max} {...register("chat.maxTokens")} />
            </Field>
            <Field label={t("insights.ai.temperature.label")} hint={t(temperatureHint(chatProvider))} error={errors.chat?.temperature?.message}>
              <Input type="number" inputMode="decimal" step={0.1} min={0} max={2} placeholder={t("insights.ai.effort.default")} {...register("chat.temperature")} />
            </Field>
            <Field
              label={t("insights.ai.effort.label")}
              hint={t("insights.ai.effort.hint")}
              error={errors.chat?.effort?.message}
              className="sm:col-span-2"
            >
              <Select {...register("chat.effort")}>
                {Object.entries(EFFORT_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {t(label)}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        </Section>

        <TestSection run={runTest} />

        <Section
          layout="side"
          title={t("insights.ai.backups")}
          description={backups.length === 0 ? t("insights.ai.noBackups") : t("insights.ai.backupsPrivacy")}
        >
          <Controller
            name="chat.fallbacks"
            control={control}
            render={({ field }) => (
              <div className="max-w-[40rem]">
                {backups.map((provider) => (
                  <Field
                    key={provider.name}
                    label={`${providerLabel(t, provider.name)} (${provider.chatModel})`}
                    inline
                    className="border-b border-rule py-3 first:pt-0 [&>div]:justify-between"
                  >
                    <Switch
                      checked={field.value.includes(provider.name)}
                      onChange={(event) =>
                        field.onChange(
                          // Keeps the order in which the server asks them.
                          backups
                            .map(({ name }) => name)
                            .filter((name) => (name === provider.name ? event.target.checked : field.value.includes(name))),
                        )
                      }
                    />
                  </Field>
                ))}
              </div>
            )}
          />
          {errors.chat?.fallbacks ? (
            <p role="alert" className="text-fine font-semibold text-danger">
              {errors.chat.fallbacks.message}
            </p>
          ) : null}
        </Section>

        <Section
          layout="side"
          title={t("insights.ai.embeddingTitle")}
          description={overview.personalization ? t("insights.ai.embeddingDescription") : t("insights.ai.embeddingUnused")}
        >
          <div className="grid max-w-[40rem] gap-5 sm:grid-cols-2">
            <Field label={t("insights.ai.embeddingProvider")} required error={errors.embeddings?.provider?.message}>
              <ProviderSelect
                providers={providers.filter((provider) => provider.embeddingModel)}
                {...register("embeddings.provider", {
                  onChange: (event) =>
                    setValue("embeddings.model", defaultModel(event.target.value, "embeddingModel"), { shouldDirty: true, shouldValidate: true }),
                })}
              />
            </Field>
            <Field label={t("insights.ai.embeddingModel")} required error={errors.embeddings?.model?.message}>
              <Input spellCheck={false} autoComplete="off" {...register("embeddings.model")} />
            </Field>
          </div>
          {embeddingChanged ? (
            <p className="mt-4 max-w-[40rem] text-small" role="note">
              {rich(t("insights.ai.embeddingChanged"), {
                link: (content) => (
                  <Link href="/admin/personalization" className="font-semibold underline underline-offset-4">
                    {content}
                  </Link>
                ),
              })}
            </p>
          ) : null}
        </Section>

        <ProviderStatus providers={providers} />
      </div>
      <SaveBar dirty={isDirty} saving={saving} onDiscard={() => reset()} discardNeedsChanges />
    </Form>
  );
}

function ProviderSelect({
  providers,
  ref,
  ...props
}: { providers: AIProviderInfo[]; ref?: React.Ref<HTMLSelectElement> } & React.SelectHTMLAttributes<HTMLSelectElement>) {
  const { t } = useI18n();
  return (
    <Select ref={ref} {...props}>
      {providers.map((provider) => (
        <option key={provider.name} value={provider.name} disabled={!provider.configured}>
          {providerLabel(t, provider.name)}
          {provider.configured ? "" : ` ${t("insights.ai.unconfigured")}`}
        </option>
      ))}
    </Select>
  );
}

/** Asks the chosen model something, before the visitors do. */
function TestSection({ run }: { run: (prompt: string) => Promise<ActionResult<AITestResult> | null> }) {
  const { t } = useI18n();
  const [prompt, setPrompt] = useState(t("insights.ai.testExample"));
  const [result, setResult] = useState<ActionResult<AITestResult> | null>(null);
  const [testing, startTesting] = useTransition();

  const start = () => {
    setResult(null);
    startTesting(async () => {
      try {
        setResult(await run(prompt));
      } catch {
        setResult({ success: false, error: describeProviderFailure(t, null) });
      }
    });
  };

  return (
    <Section layout="side" title={t("insights.ai.testTitle")} description={t("insights.ai.testDescription")}>
      <div className="max-w-[40rem] space-y-4">
        <Field label={t("insights.ai.testPrompt")}>
          <Textarea rows={2} maxLength={2000} value={prompt} onChange={(event) => setPrompt(event.target.value)} />
        </Field>
        <Button variant="secondary" onClick={start} disabled={prompt.trim() === ""} pending={testing}>
          {testing ? t("insights.ai.testWaiting") : t("insights.ai.testSend")}
        </Button>
        <div role="status" aria-live="polite">
          {result && !result.success ? <Notice tone="error">{result.error}</Notice> : null}
          {result?.success ? <TestAnswer result={result.data} /> : null}
        </div>
      </div>
    </Section>
  );
}

function TestAnswer({ result }: { result: AITestResult }) {
  const { t, format } = useI18n();
  const facts = [
    `${providerLabel(t, result.provider)} ${result.model}`,
    format.duration(result.latencyMs),
    t("insights.ai.tokens", { count: format.number(result.promptTokens + result.completionTokens + result.thoughtTokens) }),
    result.costUsd === null ? t("insights.ai.costUnknown") : t("insights.ai.costAbout", { cost: format.usd(result.costUsd) }),
  ];
  return (
    <div className="space-y-2 bg-shade p-4">
      <p className="max-h-60 overflow-y-auto whitespace-pre-wrap break-words" tabIndex={0} role="region" aria-label={t("insights.ai.testAnswer")}>
        {result.answer}
      </p>
      {result.finishReason === "length" ? <p className="font-semibold">{t("insights.ai.testCut")}</p> : null}
      <p className="text-fine text-ink-2">{facts.join(", ")}</p>
    </div>
  );
}

function ProviderStatus({ providers }: { providers: AIProviderInfo[] }) {
  const { t } = useI18n();
  return (
    <Section layout="side" title={t("insights.ai.keysTitle")} description={t("insights.ai.keysDescription")}>
      <ul className="max-w-[40rem]">
        {providers
          .filter((provider) => provider.setting)
          .map((provider) => (
            <li key={provider.name} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-rule py-3 first:pt-0">
              <div>
                <p className="font-semibold">{providerLabel(t, provider.name)}</p>
                <p className="font-mono text-fine break-all text-ink-2">{provider.setting}</p>
              </div>
              <span className={clsx("text-small", !provider.configured && "text-ink-2")}>
                {provider.configured ? t("insights.ai.configured") : t("insights.ai.missing")}
              </span>
            </li>
          ))}
      </ul>
    </Section>
  );
}
