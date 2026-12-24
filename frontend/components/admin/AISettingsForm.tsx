"use client";

import { useState, useTransition } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";

import type { ActionResult } from "@/lib/action-result";
import { describeProviderFailure, EFFORT_LABELS, providerLabel, temperatureHint } from "@/lib/ai";
import { applyFieldErrors } from "@/lib/form-errors";
import { useI18n } from "@/lib/i18n/client";
import { rich } from "@/lib/i18n/rich";
import type { AIOverview, AIProviderInfo, AITestResult } from "@/lib/types/admin";
import { AI_MAX_TOKENS, aiSettingsSchema, type AISettingsFormInput, type AISettingsFormValues, type AITestInput } from "@/lib/validators";

import { Form } from "@/components/ui/Form";
import { SaveBar } from "./SaveBar";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import { Field } from "./ui/field";
import { Input } from "./ui/input";
import { Select } from "./ui/select";
import { StatusMessage, STATUS_TONES, type Status } from "./ui/status-message";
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
  useUnsavedChanges(isDirty && !saving);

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

  const restoreServerSettings = () => {
    if (!window.confirm(t("insights.ai.confirmRestore"))) return;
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
      <StatusMessage status={status} className="mb-4" />
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <Card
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
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("insights.ai.provider")} required error={errors.chat?.provider?.message}>
                <ProviderSelect
                  providers={providers.filter((provider) => provider.chatModel)}
                  {...register("chat.provider", { onChange: (event) => chooseChatProvider(event.target.value) })}
                />
              </Field>
              <Field label={t("insights.ai.model")} required error={errors.chat?.model?.message}>
                <Input spellCheck={false} autoComplete="off" {...register("chat.model")} />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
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
            </div>
            <Field
              label={t("insights.ai.effort.label")}
              hint={t("insights.ai.effort.hint")}
              error={errors.chat?.effort?.message}
            >
              <Select {...register("chat.effort")}>
                {Object.entries(EFFORT_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {t(label)}
                  </option>
                ))}
              </Select>
            </Field>

            <fieldset className="space-y-3 border-t border-border pt-4">
              <legend className="float-left mb-1 w-full text-sm font-medium text-foreground">{t("insights.ai.backups")}</legend>
              {backups.length === 0 ? (
                <p className="clear-both text-sm text-muted-foreground">
                  {t("insights.ai.noBackups")}
                </p>
              ) : (
                <Controller
                  name="chat.fallbacks"
                  control={control}
                  render={({ field }) => (
                    <div className="clear-both space-y-3">
                      {backups.map((provider) => (
                        <Field key={provider.name} label={`${providerLabel(t, provider.name)} (${provider.chatModel})`} inline className="[&>div]:justify-between">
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
                      <p className="text-xs text-muted-foreground">
                        {t("insights.ai.backupsPrivacy")}
                      </p>
                    </div>
                  )}
                />
              )}
              {errors.chat?.fallbacks ? (
                <p role="alert" className="text-xs font-medium text-destructive">
                  {errors.chat.fallbacks.message}
                </p>
              ) : null}
            </fieldset>
          </div>
        </Card>

        <div className="space-y-6">
          <TestCard run={runTest} />
          <Card
            title={t("insights.ai.embeddingTitle")}
            description={
              overview.personalization
                ? t("insights.ai.embeddingDescription")
                : t("insights.ai.embeddingUnused")
            }
          >
            <div className="grid gap-4 sm:grid-cols-2">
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
              <p className="mt-3 text-sm text-muted-foreground" role="note">
                {rich(t("insights.ai.embeddingChanged"), {
                  link: (content) => (
                    <Link href="/admin/personalization" className="font-medium text-primary underline underline-offset-4">
                      {content}
                    </Link>
                  ),
                })}
              </p>
            ) : null}
          </Card>
          <ProviderStatus providers={providers} />
        </div>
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

function TestCard({ run }: { run: (prompt: string) => Promise<ActionResult<AITestResult> | null> }) {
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
    <Card title={t("insights.ai.testTitle")} description={t("insights.ai.testDescription")}>
      <div className="space-y-4">
        <Field label={t("insights.ai.testPrompt")}>
          <Textarea rows={2} maxLength={2000} value={prompt} onChange={(event) => setPrompt(event.target.value)} />
        </Field>
        <Button variant="secondary" onClick={start} disabled={testing || prompt.trim() === ""}>
          {testing ? t("insights.ai.testWaiting") : t("insights.ai.testSend")}
        </Button>
        <div role="status" aria-live="polite" className="text-sm">
          {result && !result.success ? <p className={`rounded-md border px-3 py-2 ${STATUS_TONES.error}`}>{result.error}</p> : null}
          {result?.success ? <TestAnswer result={result.data} /> : null}
        </div>
      </div>
    </Card>
  );
}

function TestAnswer({ result }: { result: AITestResult }) {
  const { t, format } = useI18n();
  const facts = [
    `${providerLabel(t, result.provider)} · ${result.model}`,
    format.duration(result.latencyMs),
    t("insights.ai.tokens", { count: format.number(result.promptTokens + result.completionTokens + result.thoughtTokens) }),
    result.costUsd === null ? t("insights.ai.costUnknown") : t("insights.ai.costAbout", { cost: format.usd(result.costUsd) }),
  ];
  return (
    <div className="space-y-2 rounded-xl border border-border bg-muted p-4 text-sm text-foreground">
      <p className="max-h-60 overflow-y-auto whitespace-pre-wrap break-words" tabIndex={0} role="region" aria-label={t("insights.ai.testAnswer")}>
        {result.answer}
      </p>
      {result.finishReason === "length" ? <p className="font-medium">{t("insights.ai.testCut")}</p> : null}
      <p className="text-xs text-muted-foreground">{facts.join(" · ")}</p>
    </div>
  );
}

function ProviderStatus({ providers }: { providers: AIProviderInfo[] }) {
  const { t } = useI18n();
  return (
    <Card title={t("insights.ai.keysTitle")} description={t("insights.ai.keysDescription")}>
      <ul className="divide-y divide-border">
        {providers
          .filter((provider) => provider.setting)
          .map((provider) => (
            <li key={provider.name} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm first:pt-0 last:pb-0">
              <div>
                <p className="font-medium text-foreground">{providerLabel(t, provider.name)}</p>
                <p className="break-all font-mono text-xs text-muted-foreground">{provider.setting}</p>
              </div>
              <Badge tone={provider.configured ? "success" : "info"}>{provider.configured ? t("insights.ai.configured") : t("insights.ai.missing")}</Badge>
            </li>
          ))}
      </ul>
    </Card>
  );
}
